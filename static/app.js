const $ = id => document.getElementById(id);
let selectedFile = null;
let stream = null;
let previewUrl = null;
let isAnalyzing = false;
let scans = JSON.parse($('initialScans').textContent || '[]');
const csrfToken = document.querySelector('meta[name="csrf-token"]').content;
const allowedExtensions = new Set(['jpg', 'jpeg', 'png', 'webp']);
const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

function showPage(id) {
  document.querySelectorAll('.page').forEach(page => page.classList.remove('active-page'));
  $(id).classList.add('active-page');
  document.querySelectorAll('.nav[data-target]').forEach(nav => {
    nav.classList.toggle('active', nav.dataset.target === id);
  });
  $('crumbName').textContent = id === 'dashboard' ? 'Overview' : id === 'scanner' ? 'Disease scanner' : 'Scan history';
  window.scrollTo(0, 0);
  if (id === 'history') renderHistory();
}

document.querySelectorAll('.nav[data-target]').forEach(nav => {
  nav.addEventListener('click', () => showPage(nav.dataset.target));
});

$('dropzone').addEventListener('click', event => {
  if (!isAnalyzing && event.target.id !== 'browseBtn') $('fileInput').click();
});
$('browseBtn').addEventListener('click', event => {
  event.stopPropagation();
  if (!isAnalyzing) $('fileInput').click();
});
$('fileInput').addEventListener('change', event => setFile(event.target.files[0]));

function setFile(file) {
  if (!file || isAnalyzing) return;
  const extension = file.name.includes('.') ? file.name.split('.').pop().toLowerCase() : '';
  if (!allowedExtensions.has(extension) || (file.type && !allowedMimeTypes.has(file.type))) {
    clearSelectedFile();
    toast('Please choose a valid JPG, JPEG, PNG or WEBP image.');
    return;
  }
  if (file.size === 0) {
    clearSelectedFile();
    toast('This image is empty. Choose another file.');
    return;
  }
  if (file.size > 8 * 1024 * 1024) {
    clearSelectedFile();
    toast('Image must be smaller than 8 MB.');
    return;
  }

  selectedFile = file;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = URL.createObjectURL(file);
  $('preview').src = previewUrl;
  $('preview').hidden = false;
  $('uploadPrompt').hidden = true;
  $('fileName').textContent = file.name;
  $('analyzeBtn').disabled = false;
  $('analysisError').hidden = true;
}

function clearSelectedFile() {
  selectedFile = null;
  $('fileInput').value = '';
  $('preview').hidden = true;
  $('preview').removeAttribute('src');
  $('uploadPrompt').hidden = false;
  $('fileName').textContent = '';
  $('analyzeBtn').disabled = true;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = null;
}

$('dropzone').addEventListener('dragover', event => {
  event.preventDefault();
  if (!isAnalyzing) $('dropzone').style.borderColor = '#39805b';
});
$('dropzone').addEventListener('dragleave', () => {
  $('dropzone').style.borderColor = '';
});
$('dropzone').addEventListener('drop', event => {
  event.preventDefault();
  $('dropzone').style.borderColor = '';
  if (!isAnalyzing) setFile(event.dataTransfer.files[0]);
});

$('cameraBtn').onclick = async () => {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    $('video').srcObject = stream;
    $('cameraBox').hidden = false;
  } catch (_error) {
    toast('Camera unavailable. Allow camera permission or upload a photo.');
  }
};
$('closeCamera').onclick = closeCamera;

function closeCamera() {
  if (stream) stream.getTracks().forEach(track => track.stop());
  stream = null;
  $('cameraBox').hidden = true;
}

$('captureBtn').onclick = () => {
  const video = $('video');
  if (!video.videoWidth || !video.videoHeight) {
    toast('The camera is not ready yet. Please wait and try again.');
    return;
  }
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext('2d').drawImage(video, 0, 0);
  canvas.toBlob(blob => {
    if (!blob) {
      toast('Could not capture the photo. Please try again.');
      return;
    }
    setFile(new File([blob], 'camera-leaf.jpg', { type: 'image/jpeg' }));
    closeCamera();
  }, 'image/jpeg', 0.92);
};

$('analyzeBtn').onclick = async () => {
  if (!selectedFile || isAnalyzing) return;
  isAnalyzing = true;
  const button = $('analyzeBtn');
  button.disabled = true;
  button.innerHTML = '<span class="button-spinner"></span> Analyzing…';
  $('resultEmpty').hidden = true;
  $('resultContent').hidden = true;
  $('analysisError').hidden = true;
  $('analysisLoading').hidden = false;

  const formData = new FormData();
  formData.append('image', selectedFile);
  formData.append('crop', $('crop').value);
  formData.append('language', window.leafcareLanguage ? window.leafcareLanguage() : 'en');

  try {
    const response = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'X-CSRFToken': csrfToken },
      body: formData
    });
    let data;
    try {
      data = await response.json();
    } catch (_error) {
      throw new Error(response.ok
        ? 'The server returned an unreadable response. Please try again.'
        : `The request failed (HTTP ${response.status}). Please try again.`);
    }
    if (!response.ok) {
      throw new Error(data.error || `Analysis failed (HTTP ${response.status}). Please try again.`);
    }
    if (!data || !data.disease || !data.scan) {
      throw new Error('The model returned an incomplete result. Please try again.');
    }
    displayResult(data);
    scans.unshift(data.scan);
    updateDashboard();
    toast('AI screening complete. Your result has been saved.');
  } catch (error) {
    $('analysisError').textContent = error.message || 'The hosted AI model could not complete the analysis. Please try again.';
    $('analysisError').hidden = false;
    toast($('analysisError').textContent);
  } finally {
    isAnalyzing = false;
    $('analysisLoading').hidden = true;
    button.disabled = !selectedFile;
    button.innerHTML = 'Analyze leaf <span>→</span>';
  }
};

function displayResult(data) {
  $('resultDisease').textContent = data.disease;
  const status = data.health_status || 'Uncertain';
  const statusBadge = $('healthStatus');
  statusBadge.textContent = status;
  statusBadge.className = `health-status ${status === 'Healthy' ? 'healthy' : status === 'Needs attention' ? 'attention' : 'uncertain'}`;
  $('adviceText').textContent = data.advice || 'Follow up with a local agricultural expert to confirm the result.';

  const topPredictions = $('topPredictions');
  topPredictions.replaceChildren();
  if (Array.isArray(data.top_predictions) && data.top_predictions.length) {
    data.top_predictions.slice(0, 3).forEach(item => {
      const row = document.createElement('div');
      row.className = 'top-prediction-row';
      const label = document.createElement('span');
      label.textContent = item.label;
      row.append(label);
      topPredictions.appendChild(row);
    });
  } else {
    const unavailable = document.createElement('span');
    unavailable.textContent = 'No alternative predictions were provided.';
    topPredictions.appendChild(unavailable);
  }
  $('resultContent').hidden = false;
}

function isAttentionScan(scan) {
  return scan.health_status !== 'Healthy';
}

function updateDashboard() {
  $('totalScans').textContent = scans.length;
  $('healthyCount').textContent = scans.filter(scan => scan.health_status === 'Healthy').length;
  $('attentionCount').textContent = scans.filter(isAttentionScan).length;
  $('cropCount').textContent = new Set(scans.map(scan => scan.crop)).size;
  const recentList = $('recentList');
  if (!scans.length) {
    recentList.className = 'empty-state';
    recentList.innerHTML = '<div class="empty-icon">▧</div><b>No scans yet</b><p>Your recent scan activity will show up here.</p>';
    return;
  }
  recentList.className = 'recent-list';
  recentList.innerHTML = scans.slice(0, 5).map(scan =>
    `<div class="recent-scan-row"><div><b>${escapeHtml(scan.crop)}</b><small>${escapeHtml(scan.time)}</small></div><div>${escapeHtml(scan.disease)}</div><div class="history-status">${escapeHtml(scan.health_status)}</div></div>`
  ).join('');
}

function renderHistory() {
  const query = ($('historySearch')?.value || '').trim().toLowerCase();
  const status = $('historyStatus')?.value || 'all';
  const filtered = scans.filter(scan => {
    const matchesQuery = [scan.crop, scan.disease, scan.advice, scan.time].some(value => String(value || '').toLowerCase().includes(query));
    return matchesQuery && (status === 'all' || scan.health_status === status);
  });
  $('historyCount').textContent = `${filtered.length} of ${scans.length} records`;
  const historyTable = $('historyTable');
  if (!scans.length || !filtered.length) {
    historyTable.className = 'empty-state';
    historyTable.innerHTML = scans.length
      ? '<div class="empty-icon">⌕</div><b>No matching scans</b><p>Try another search or status filter.</p>'
      : '<div class="empty-icon">▤</div><b>No scan records</b><p>Complete your first scan to build your history.</p>';
    return;
  }
  historyTable.className = 'scan-history';
  historyTable.innerHTML = `
    <div class="scan-history-row scan-history-head"><div>PLANT</div><div>DISEASE</div><div>HEALTH</div><div>DATE &amp; TIME</div><div>TREATMENT SUGGESTIONS</div></div>
    ${filtered.map(scan => `
      <article class="scan-history-row">
        <div><small class="history-label">Plant</small><b>${escapeHtml(scan.crop)}</b></div>
        <div><small class="history-label">Disease</small><span>${escapeHtml(scan.disease)}</span></div>
        <div><small class="history-label">Health</small><span class="history-status">${escapeHtml(scan.health_status)}</span></div>
        <div><small class="history-label">Scanned</small><span>${escapeHtml(scan.time)}</span></div>
        <div class="history-advice"><small class="history-label">Suggested next steps</small><span>${escapeHtml(scan.advice)}</span></div>
      </article>
    `).join('')}`;
}


$('historySearch').addEventListener('input', renderHistory);
$('historyStatus').addEventListener('change', renderHistory);

$('exportHistory').onclick = () => {
  if (!scans.length) { toast('There are no scans to export yet.'); return; }
  const columns = ['Date & time', 'Crop', 'Disease', 'Health status', 'Suggested next steps'];
  const rows = scans.map(scan => [scan.time, scan.crop, scan.disease, scan.health_status, scan.advice]);
  const csvCell = value => '"' + String(value ?? '').replace(/"/g, '""') + '"';
  const csv = '\uFEFF' + [columns, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url; link.download = 'leafcare-scan-history.csv';
  document.body.appendChild(link); link.click(); link.remove();
  URL.revokeObjectURL(url);
  toast('Scan history exported as CSV.');
};

$('printResult').onclick = () => {
  const content = $('resultContent');
  if (content.hidden) return;
  const popup = window.open('', '_blank', 'width=800,height=700');
  if (!popup) { toast('Please allow pop-ups to print your result.'); return; }
  const disease = $('resultDisease').textContent;
  const status = $('healthStatus').textContent;
  const advice = $('adviceText').textContent;
  const predictions = Array.from($('topPredictions').querySelectorAll('span')).map(node => node.textContent);
  popup.document.write('<!doctype html><html><head><title>LeafCare AI report</title><meta charset="utf-8"><style>body{font:16px Arial,sans-serif;max-width:760px;margin:40px auto;padding:0 24px;color:#24382b}h1{color:#1d714e}.status{font-weight:bold;padding:8px 12px;background:#edf6ef;border-radius:8px;display:inline-block}.box{border:1px solid #dce7df;border-radius:10px;padding:16px;margin:18px 0;line-height:1.6}small{color:#64756b}</style></head><body><h1>LeafCare AI</h1><small>Plant health screening report</small><h2>' + escapeHtml(disease) + '</h2><p class="status">' + escapeHtml(status) + '</p><div class="box"><b>Suggested next steps</b><p>' + escapeHtml(advice) + '</p></div><div class="box"><b>Other likely predictions</b><p>' + predictions.map(escapeHtml).join('<br>') + '</p></div><small>AI screening is not a confirmed diagnosis. Consult a qualified agricultural expert.</small><script>window.onload=()=>window.print()<\/script></body></html>');
  popup.document.close();
};

$('clearHistory').onclick = async () => {
  if (!confirm('Delete all scan history saved to your account?')) return;
  const button = $('clearHistory');
  button.disabled = true;
  try {
    const response = await fetch('/api/history', {
      method: 'DELETE',
      headers: { 'X-CSRFToken': csrfToken }
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Scan history could not be deleted.');
    scans = [];
    updateDashboard();
    renderHistory();
    toast('Your scan history has been deleted.');
  } catch (error) {
    toast(error.message || 'Scan history could not be deleted.');
  } finally {
    button.disabled = false;
  }
};

$('voiceNav').onclick = () => {
  if (!('speechSynthesis' in window)) {
    toast('Voice assistant is not supported in this browser.');
    return;
  }
  const language = window.leafcareLanguage ? window.leafcareLanguage() : 'en';
  const messages = {
    en: `Welcome to LeafCare AI, ${document.querySelector('.profile-copy b').textContent}. Upload a clear photo of a plant leaf, choose the crop, and select analyze leaf. AI screening results should be confirmed by an agriculture expert.`,
    hi: `LeafCare AI में आपका स्वागत है। पौधे की पत्ती की साफ़ फोटो अपलोड करें, फसल चुनें और जाँच करें। AI के परिणाम की पुष्टि कृषि विशेषज्ञ से करवाएँ।`,
    mr: `LeafCare AI मध्ये तुमचे स्वागत आहे. पानाचा स्पष्ट फोटो अपलोड करा, पीक निवडा आणि तपासणी करा. AI निष्कर्षांची खात्री कृषी तज्ज्ञांकडून करून घ्या.`
  };
  const message = new SpeechSynthesisUtterance(messages[language] || messages.en);
  message.lang = language === 'hi' ? 'hi-IN' : language === 'mr' ? 'mr-IN' : 'en-IN';
  message.rate = 0.95;
  speechSynthesis.speak(message);
  toast('Voice assistant is speaking.');
};

function toast(message) {
  const element = $('toast');
  element.textContent = message;
  element.classList.add('show');
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => element.classList.remove('show'), 3500);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[character]));
}

updateDashboard();
