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
  $('historyCount').textContent = `${scans.length} records`;
  const historyTable = $('historyTable');
  if (!scans.length) {
    historyTable.className = 'empty-state';
    historyTable.innerHTML = '<div class="empty-icon">▤</div><b>No scan records</b><p>Complete your first scan to build your history.</p>';
    return;
  }
  historyTable.className = 'scan-history';
  historyTable.innerHTML = `
    <div class="scan-history-row scan-history-head"><div>PLANT</div><div>DISEASE</div><div>HEALTH</div><div>DATE &amp; TIME</div><div>TREATMENT SUGGESTIONS</div></div>
    ${scans.map(scan => `
      <article class="scan-history-row">
        <div><small class="history-label">Plant</small><b>${escapeHtml(scan.crop)}</b></div>
        <div><small class="history-label">Disease</small><span>${escapeHtml(scan.disease)}</span></div>
        <div><small class="history-label">Health</small><span class="history-status">${escapeHtml(scan.health_status)}</span></div>
        <div><small class="history-label">Scanned</small><span>${escapeHtml(scan.time)}</span></div>
        <div class="history-advice"><small class="history-label">Suggested next steps</small><span>${escapeHtml(scan.advice)}</span></div>
      </article>
    `).join('')}`;
}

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
