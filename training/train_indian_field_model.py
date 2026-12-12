#!/usr/bin/env python3
"""Train a NEW Indian field-leaf classifier with farmer/field-aware validation.

This does not train automatically. Supply reviewed, consented image files
and a CSV manifest, then run from the repo root:

 python -m pip install -r training/requirements.txt
 python training/train_indian_field_model.py --manifest data/field_images.csv --epochs 20 --output training/runs/india-v1

CSV columns: path,crop,disease,split,field_id
- path: relative to manifest folder or absolute path
- crop: code from data/indian_crop_catalog.json
- disease: expert-confirmed class label, or Healthy
- split: train, val or test (test stays untouched until final evaluation)
- field_id: farm/plot/collection group. NEVER overlap groups across splits.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import random
from collections import Counter
from pathlib import Path

import torch
from PIL import Image, ImageOps
from torch import nn
from torch.utils.data import DataLoader, Dataset
from torchvision import models, transforms


def load_manifest(file: Path):
    if not file.is_file():
        raise FileNotFoundError(f"Missing manifest CSV: {file}")
    required = {"path", "crop", "disease", "split", "field_id"}
    with file.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if not required.issubset(reader.fieldnames or []):
            raise ValueError(f"Manifest must contain: {sorted(required)}")
        rows = [dict(row) for row in reader]
    if not rows:
        raise ValueError("Manifest has no images")
    catalog_path = Path(__file__).resolve().parents[1] / "data" / "indian_crop_catalog.json"
    with catalog_path.open(encoding="utf-8") as stream:
        crops = {item["code"] for item in json.load(stream)["crops"]}
    splits = {"train", "val", "test"}
    seen_paths, groups, labels_by_split = {}, {}, {split: Counter() for split in splits}
    clean = []
    for index, row in enumerate(rows, start=2):
        rel = (row["path"] or "").strip()
        crop = (row["crop"] or "").strip()
        disease = (row["disease"] or "").strip()
        split = (row["split"] or "").strip().lower()
        field_id = (row["field_id"] or "").strip()
        if not rel or not disease or not field_id:
            raise ValueError(f"Row {index}: path, disease and field_id are required")
        if crop not in crops or crop == "Other":
            raise ValueError(f"Row {index}: unknown or unspecified crop: {crop}")
        if split not in splits:
            raise ValueError(f"Row {index}: split must be train, val or test")
        path = Path(rel).expanduser()
        if not path.is_absolute():
            path = file.parent / path
        path = path.resolve()
        if not path.is_file():
            raise FileNotFoundError(f"Row {index}: {path}")
        if str(path) in seen_paths:
            raise ValueError(f"Duplicate image path in rows {seen_paths[str(path)]} and {index}")
        seen_paths[str(path)] = index
        if field_id in groups and groups[field_id] != split:
            raise ValueError(f"Leakage: field_id {field_id!r} appears in multiple data splits")
        groups[field_id] = split
        label = f"{crop}::{disease}"
        labels_by_split[split][label] += 1
        clean.append({"path": path, "crop": crop, "label": label, "split": split, "field_id": field_id})
    classes = sorted(labels_by_split["train"])
    if len(classes) < 2:
        raise ValueError("Train at least two image classes, including Healthy for relevant crops")
    if set(labels_by_split["val"]) != set(classes) or set(labels_by_split["test"]) != set(classes):
        raise ValueError("All classes must be represented separately in train, validation and test")
    return clean, classes, {split: dict(count) for split, count in labels_by_split.items()}


class FieldImages(Dataset):
    def __init__(self, rows, classes, transform):
        self.rows = list(rows)
        self.classes = {name: i for i, name in enumerate(classes)}
        self.transform = transform

    def __len__(self):
        return len(self.rows)

    def __getitem__(self, idx):
        row = self.rows[idx]
        with Image.open(row["path"]) as original:
            image = ImageOps.exif_transpose(original).convert("RGB")
        return self.transform(image), self.classes[row["label"]]


def macro_f1(truth, predicted, class_count):
    confusion = [[0] * class_count for _ in range(class_count)]
    for actual, guess in zip(truth, predicted):
        confusion[actual][guess] += 1
    scores = []
    for cls in range(class_count):
        tp = confusion[cls][cls]
        fp = sum(confusion[k][cls] for k in range(class_count) if k != cls)
        fn = sum(confusion[cls][k] for k in range(class_count) if k != cls)
        scores.append(2 * tp / max(1, 2 * tp + fp + fn))
    accuracy = sum(confusion[i][i] for i in range(class_count)) / max(1, len(truth))
    return sum(scores) / len(scores), accuracy, confusion


@torch.no_grad()
def evaluate(model, loader, device, count):
    model.eval()
    truth, guesses = [], []
    for images, targets in loader:
        output = model(images.to(device))
        guesses.extend(output.argmax(dim=1).cpu().tolist())
        truth.extend(targets.tolist())
    f1, accuracy, confusion = macro_f1(truth, guesses, count)
    return {"macro_f1": round(f1, 5), "accuracy": round(accuracy, 5), "confusion": confusion}


def train(args):
    random.seed(args.seed)
    torch.manual_seed(args.seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(args.seed)
    rows, classes, distribution = load_manifest(Path(args.manifest).resolve())
    print("Dataset:", {split: sum(count.values()) for split, count in distribution.items()})
    print("Classes:", classes)
    device = torch.device("cuda" if torch.cuda.is_available() and not args.cpu else "cpu")
    size = 224
    train_transform = transforms.Compose([
        transforms.RandomResizedCrop(size, scale=(0.65, 1.0)),
        transforms.RandomHorizontalFlip(),
        transforms.RandomVerticalFlip(p=0.25),
        transforms.RandomRotation(degrees=15),
        transforms.ColorJitter(brightness=0.2, contrast=0.2, saturation=0.15),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])
    eval_transform = transforms.Compose([
        transforms.Resize((256, 256)),
        transforms.CenterCrop(size),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])
    loaders = {
        split: DataLoader(
            FieldImages([r for r in rows if r["split"] == split], classes,
                        train_transform if split == "train" else eval_transform),
            batch_size=args.batch_size, shuffle=(split == "train"),
            num_workers=0, pin_memory=device.type == "cuda",
        )
        for split in ("train", "val", "test")
    }
    weights = (models.MobileNet_V3_Small_Weights.DEFAULT if args.pretrained else None)
    model = models.mobilenet_v3_small(weights=weights)
    classifier_in = model.classifier[-1].in_features
    model.classifier[-1] = nn.Linear(classifier_in, len(classes))
    model = model.to(device)
    counts = distribution["train"]
    class_weights = torch.tensor(
        [min(5.0, max(0.25, len(rows) / max(1, len(classes) * counts[c]))) for c in classes],
        dtype=torch.float32, device=device,
    )
    criterion = nn.CrossEntropyLoss(weight=class_weights, label_smoothing=0.05)
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=1e-4)
    target_dir = Path(args.output).expanduser().resolve()
    target_dir.mkdir(parents=True, exist_ok=True)
    best_f1, patience = -1.0, 0
    history = []
    checkpoint = target_dir / "best_model.pt"
    for epoch in range(1, args.epochs + 1):
        model.train()
        running, seen = 0.0, 0
        for x, y in loaders["train"]:
            x, y = x.to(device), y.to(device)
            optimizer.zero_grad(set_to_none=True)
            prediction = model(x)
            loss = criterion(prediction, y)
            loss.backward()
            optimizer.step()
            running += loss.item() * len(y)
            seen += len(y)
        val = evaluate(model, loaders["val"], device, len(classes))
        record = {"epoch": epoch, "training_loss": round(running / max(seen, 1), 5),
                  "val_macro_f1": val["macro_f1"], "val_accuracy": val["accuracy"]}
        history.append(record)
        print(json.dumps(record))
        if val["macro_f1"] > best_f1:
            best_f1 = val["macro_f1"]
            patience = 0
            torch.save({"state_dict": model.state_dict(), "classes": classes,
                        "architecture": "mobilenet_v3_small", "image_size": size,
                        "note": "Use only after external field validation and threshold calibration"},
                       checkpoint)
        else:
            patience += 1
            if patience >= args.patience:
                print("Early stop: no validation F1 improvement")
                break
    saved = torch.load(checkpoint, map_location="cpu", weights_only=False)
    model.load_state_dict(saved["state_dict"])
    test = evaluate(model, loaders["test"], device, len(classes))
    report = {
        "architecture": "mobilenet_v3_small", "trained_on": "user-provided, expert-reviewed Indian field images",
        "data_split": "field_id grouped; separate train/val/test",
        "dataset_count": distribution, "class_names": classes,
        "validation_history": history, "test_metrics": test,
        "device": str(device), "checkpoint": str(checkpoint),
        "caution": "Test metrics are specific to this dataset. Evaluate on independent farms, seasons and devices before deployment.",
    }
    (target_dir / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("Saved:", checkpoint, "Test macro-F1:", test["macro_f1"])
    print("NO DEPLOYMENT occurred: validate on held-out Indian farms before replacing the hosted model.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", required=True, help="CSV dataset manifest with field_id split")
    parser.add_argument("--output", default="training/runs/indian-field-v1")
    parser.add_argument("--epochs", type=int, default=20)
    parser.add_argument("--batch-size", type=int, default=16)
    parser.add_argument("--lr", type=float, default=0.0003)
    parser.add_argument("--seed", type=int, default=2026)
    parser.add_argument("--patience", type=int, default=5)
    parser.add_argument("--cpu", action="store_true")
    parser.add_argument("--pretrained", action=argparse.BooleanOptionalAction, default=True)
    train(parser.parse_args())
