// 全局变量
let currentTaskId = null;
let pollingInterval = null;
let generationHistory = [];

// DOM元素
const apiKeyInput = document.getElementById('apiKeyInput');
const saveApiKeyBtn = document.getElementById('saveApiKeyBtn');
const clearApiKeyBtn = document.getElementById('clearApiKeyBtn');
const apiKeyStatus = document.getElementById('apiKeyStatus');
const promptInput = document.getElementById('promptInput');
const qualitySelect = document.getElementById('qualitySelect');
const aspectRatioSelect = document.getElementById('aspectRatioSelect');
const formatSelect = document.getElementById('formatSelect');
const generateBtn = document.getElementById('generateBtn');
const placeholderMessage = document.getElementById('placeholderMessage');
const progressContainer = document.getElementById('progressContainer');
const progressFill = document.getElementById('progressFill');
const progressStatus = document.getElementById('progressStatus');
const resultContainer = document.getElementById('resultContainer');
const generatedImage = document.getElementById('generatedImage');
const downloadBtn = document.getElementById('downloadBtn');
const historyList = document.getElementById('historyList');
const imageModal = document.getElementById('imageModal');
const modalImage = document.getElementById('modalImage');
const modalClose = document.getElementById('modalClose');

// 页面加载时初始化
document.addEventListener('DOMContentLoaded', function() {
    initializeApp();
});

// 初始化应用
function initializeApp() {
    // 加载保存的API密钥
    loadApiKey();

    // 加载历史记录
    loadHistory();

    // 绑定事件监听器
    bindEventListeners();
}

// 绑定事件监听器
function bindEventListeners() {
    // API密钥相关
    saveApiKeyBtn.addEventListener('click', saveApiKey);
    clearApiKeyBtn.addEventListener('click', clearApiKey);

    // 生成按钮
    generateBtn.addEventListener('click', generateImage);

    // 下载按钮
    downloadBtn.addEventListener('click', downloadImage);

    // 模态框相关
    modalClose.addEventListener('click', closeModal);
    imageModal.addEventListener('click', function(e) {
        if (e.target === imageModal) {
            closeModal();
        }
    });

    // 输入框回车提交
    promptInput.addEventListener('keydown', function(e) {
        if (e.ctrlKey && e.key === 'Enter') {
            generateImage();
        }
    });

    // API密钥输入框回车保存
    apiKeyInput.addEventListener('keydown', function(e) {
        if (e.key === 'Enter') {
            saveApiKey();
        }
    });
}

// API密钥管理
function loadApiKey() {
    const savedApiKey = localStorage.getItem('nano_banana_api_key');
    if (savedApiKey) {
        apiKeyInput.value = savedApiKey;
        updateApiKeyStatus(true);
    } else {
        updateApiKeyStatus(false);
    }
}

function saveApiKey() {
    const apiKey = apiKeyInput.value.trim();
    if (!apiKey) {
        alert('请输入有效的API密钥');
        return;
    }

    localStorage.setItem('nano_banana_api_key', apiKey);
    updateApiKeyStatus(true);
    apiKeyInput.value = '';
    alert('API密钥已保存');
}

function clearApiKey() {
    localStorage.removeItem('nano_banana_api_key');
    apiKeyInput.value = '';
    updateApiKeyStatus(false);
    alert('API密钥已清除');
}

function updateApiKeyStatus(isSet) {
    if (isSet) {
        const maskedKey = '••••••••••••••••';
        apiKeyStatus.textContent = `API密钥已设置: ${maskedKey}`;
        apiKeyStatus.style.color = '#90ee90';
    } else {
        apiKeyStatus.textContent = '未设置API密钥';
        apiKeyStatus.style.color = '#ffb6c1';
    }
}

function getApiKey() {
    return localStorage.getItem('nano_banana_api_key');
}

// 提示词管理
// 生成图片
async function generateImage() {
    const prompt = promptInput.value.trim();
    if (!prompt) {
        alert('请输入图片生成提示词');
        promptInput.focus();
        return;
    }

    const apiKey = getApiKey();
    if (!apiKey) {
        alert('请先设置API密钥');
        apiKeyInput.focus();
        return;
    }

    // 获取参数
    const quality = qualitySelect.value;
    const aspectRatio = aspectRatioSelect.value;
    const format = formatSelect.value;

    // 显示进度条
    showProgress();

    // 禁用生成按钮
    generateBtn.disabled = true;
    generateBtn.innerHTML = '<span class="loading-spinner"></span> 生成中...';

    try {
        // 创建任务
        const taskId = await createTask(prompt, aspectRatio, quality, format, apiKey);
        currentTaskId = taskId;

        // 开始轮询任务状态
        startPolling(taskId);

    } catch (error) {
        console.error('生成图片失败:', error);
        showError('生成图片失败: ' + error.message);
        hideProgress();
        resetGenerateButton();
    }
}

// 创建生成任务
async function createTask(prompt, aspectRatio, resolution, outputFormat, apiKey) {
    const requestData = {
        model: 'nano-banana-pro',
        input: {
            prompt: prompt,
            image_input: [],
            aspect_ratio: aspectRatio,
            resolution: resolution,
            output_format: outputFormat
        }
    };

    const response = await fetch('https://api.kie.ai/api/v1/jobs/createTask', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify(requestData)
    });

    const data = await response.json();

    if (data.code !== 200) {
        throw new Error(data.msg || '创建任务失败');
    }

    return data.data.taskId;
}

// 查询任务状态
async function queryTaskStatus(taskId, apiKey) {
    const response = await fetch(`https://api.kie.ai/api/v1/jobs/recordInfo?taskId=${taskId}`, {
        method: 'GET',
        headers: {
            'Authorization': `Bearer ${apiKey}`
        }
    });

    const data = await response.json();

    if (data.code !== 200) {
        throw new Error(data.msg || '查询任务状态失败');
    }

    return data.data;
}

// 开始轮询任务状态
function startPolling(taskId) {
    const apiKey = getApiKey();
    let pollCount = 0;
    const maxPolls = 120; // 最大轮询次数（约2分钟）

    pollingInterval = setInterval(async () => {
        pollCount++;

        try {
            const taskData = await queryTaskStatus(taskId, apiKey);

            if (taskData.state === 'success') {
                // 任务成功
                clearInterval(pollingInterval);
                handleTaskSuccess(taskData);
            } else if (taskData.state === 'fail') {
                // 任务失败
                clearInterval(pollingInterval);
                handleTaskFail(taskData);
            } else if (taskData.state === 'waiting') {
                // 任务进行中
                updateProgress(pollCount);
            }

            // 超时检查
            if (pollCount >= maxPolls) {
                clearInterval(pollingInterval);
                showError('生成超时，请稍后重试');
                hideProgress();
                resetGenerateButton();
            }

        } catch (error) {
            clearInterval(pollingInterval);
            console.error('查询任务状态失败:', error);
            showError('查询任务状态失败: ' + error.message);
            hideProgress();
            resetGenerateButton();
        }

    }, 1000); // 每秒轮询一次
}

// 处理任务成功
function handleTaskSuccess(taskData) {
    try {
        const resultJson = JSON.parse(taskData.resultJson);
        const imageUrl = resultJson.resultUrls[0];

        if (!imageUrl) {
            throw new Error('未获取到图片URL');
        }

        // 显示生成的图片
        showResult(imageUrl);

        // 添加到历史记录 - 获取当前表单的提示词
        const prompt = document.getElementById('promptInput').value;
        const quality = document.getElementById('qualitySelect').value;
        const aspectRatio = document.getElementById('aspectRatioSelect').value;
        const format = document.getElementById('formatSelect').value;

        addToHistory({
            prompt: prompt,
            quality: quality,
            aspectRatio: aspectRatio,
            format: format,
            imageUrl: imageUrl,
            taskId: taskData.taskId,
            timestamp: Date.now()
        });

        // 重置界面
        hideProgress();
        resetGenerateButton();

    } catch (error) {
        console.error('处理任务结果失败:', error);
        showError('处理任务结果失败: ' + error.message);
        hideProgress();
        resetGenerateButton();
    }
}

// 处理任务失败
function handleTaskFail(taskData) {
    const errorMsg = taskData.failMsg || '未知错误';
    showError(`生成失败: ${errorMsg}`);
    hideProgress();
    resetGenerateButton();
}

// 显示进度条
function showProgress() {
    placeholderMessage.style.display = 'none';
    resultContainer.style.display = 'none';
    progressContainer.style.display = 'block';
    progressStatus.textContent = '正在创建生成任务...';
}

// 隐藏进度条
function hideProgress() {
    progressContainer.style.display = 'none';
    progressFill.style.width = '0%';
}

// 更新进度
function updateProgress(pollCount) {
    const progress = Math.min((pollCount / 60) * 100, 100); // 假设60秒为完成
    progressFill.style.width = progress + '%';

    if (pollCount < 10) {
        progressStatus.textContent = '正在创建生成任务...';
    } else if (pollCount < 30) {
        progressStatus.textContent = '正在分析提示词...';
    } else if (pollCount < 50) {
        progressStatus.textContent = '正在生成图片...';
    } else {
        progressStatus.textContent = '正在优化图片质量...';
    }
}

// 显示结果
function showResult(imageUrl) {
    placeholderMessage.style.display = 'none';
    progressContainer.style.display = 'none';
    resultContainer.style.display = 'block';

    generatedImage.src = imageUrl;
    generatedImage.onload = function() {
        // 图片加载完成
    };

    generatedImage.onerror = function() {
        showError('图片加载失败');
    };
}

// 显示错误
function showError(message) {
    placeholderMessage.style.display = 'block';
    placeholderMessage.innerHTML = `
        <div style="color: #dc3545; text-align: center;">
            <strong>错误:</strong> ${message}
        </div>
    `;
    progressContainer.style.display = 'none';
    resultContainer.style.display = 'none';
}

// 重置生成按钮
function resetGenerateButton() {
    generateBtn.disabled = false;
    generateBtn.innerHTML = '生成图片';
}

// 下载图片
function downloadImage() {
    const imageUrl = generatedImage.src;
    if (!imageUrl) {
        alert('没有可下载的图片');
        return;
    }

    // 创建临时链接进行下载
    const link = document.createElement('a');
    link.href = imageUrl;
    link.download = `xiaohongshu-${Date.now()}.jpg`;
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

// 历史记录管理
function loadHistory() {
    const savedHistory = localStorage.getItem('xiaohongshu_generation_history');
    if (savedHistory) {
        generationHistory = JSON.parse(savedHistory);

        // 确保所有历史记录都有必要的字段
        generationHistory = generationHistory.map(item => ({
            id: item.id || Date.now().toString(),
            prompt: item.prompt || '无提示词信息',
            aspectRatio: item.aspectRatio || '3:4',
            quality: item.quality || '2K',
            format: item.format || 'jpg',
            imageUrl: item.imageUrl || '',
            taskId: item.taskId || '',
            timestamp: item.timestamp || Date.now(),
            status: item.status || 'completed'
        }));

        console.log('Loaded history:', generationHistory);
        renderHistory();
    } else {
        renderEmptyHistory();
    }
}

function saveHistory() {
    localStorage.setItem('xiaohongshu_generation_history', JSON.stringify(generationHistory));
}

function addToHistory(historyData) {
    try {
        const historyItem = {
            id: historyData.taskId || Date.now().toString(),
            prompt: historyData.prompt || '',
            aspectRatio: historyData.aspectRatio || '3:4',
            quality: historyData.quality || '2K',
            format: historyData.format || 'jpg',
            imageUrl: historyData.imageUrl,
            taskId: historyData.taskId,
            timestamp: historyData.timestamp || Date.now(),
            status: 'completed'
        };

        generationHistory.unshift(historyItem);

        // 限制历史记录数量
        if (generationHistory.length > 50) {
            generationHistory = generationHistory.slice(0, 50);
        }

        saveHistory();
        renderHistory();

    } catch (error) {
        console.error('添加历史记录失败:', error);
    }
}

function renderHistory() {
    if (generationHistory.length === 0) {
        renderEmptyHistory();
        return;
    }

    // 添加历史记录标题
    const historyHeader = `
        <div class="history-header">
            <span class="history-count">共 ${generationHistory.length} 条记录</span>
            <button class="btn btn-small btn-clear" onclick="clearAllHistory()">清空历史</button>
        </div>
    `;

    const html = generationHistory.map((item, index) => `
        <div class="history-item" data-index="${index}">
            <div class="history-thumbnail">
                <img src="${item.imageUrl}" alt="历史图片" onclick="event.stopPropagation(); openImageModal('${item.imageUrl}')" />
            </div>
            <div class="history-content">
                <div class="history-prompt">${escapeHtml(item.prompt)}</div>
                <div class="history-time">${formatTime(item.timestamp)}</div>
                <div class="history-actions">
                    <button class="btn btn-small btn-view" onclick="event.stopPropagation(); openImageModal('${item.imageUrl}')">查看</button>
                    <button class="btn btn-small btn-prompt" onclick="event.stopPropagation(); showPromptModal(${index})">提示词</button>
                    <button class="btn btn-small btn-download" onclick="event.stopPropagation(); downloadHistoryImage('${item.imageUrl}', '${item.id}')">下载</button>
                    <button class="btn btn-small btn-delete" onclick="event.stopPropagation(); deleteHistoryItem(${index})" title="删除这条记录">删除</button>
                </div>
            </div>
        </div>
    `).join('');

    historyList.innerHTML = historyHeader + html;
}

function renderEmptyHistory() {
    historyList.innerHTML = '<div class="empty-history">暂无历史记录</div>';
}

// 清空所有历史记录
function clearAllHistory() {
    if (confirm('确定要清空所有历史记录吗？此操作不可恢复。')) {
        generationHistory = [];
        saveHistory();
        renderHistory();
        alert('历史记录已清空');
    }
}

// 删除单条历史记录
function deleteHistoryItem(index) {
    console.log('deleteHistoryItem called with index:', index);
    console.log('generationHistory:', generationHistory);

    const item = generationHistory[index];
    if (!item) {
        console.error('No item found at index:', index);
        alert('找不到要删除的记录');
        return;
    }

    const promptText = item.prompt || '无提示词';
    const displayPrompt = promptText.length > 50 ? promptText.substring(0, 50) + '...' : promptText;

    if (confirm(`确定要删除这条记录吗？\n\n提示词：${displayPrompt}\n\n此操作不可恢复。`)) {
        generationHistory.splice(index, 1);
        saveHistory();
        renderHistory();

        // 显示删除成功提示
        const successMessage = document.createElement('div');
        successMessage.className = 'delete-success-message';
        successMessage.textContent = '记录已删除';
        successMessage.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: linear-gradient(135deg, #10b981, #34d399);
            color: white;
            padding: 12px 20px;
            border-radius: 8px;
            box-shadow: 0 4px 12px rgba(16, 185, 129, 0.3);
            z-index: 10000;
            font-size: 14px;
            font-weight: 500;
            animation: slideInRight 0.3s ease;
        `;

        document.body.appendChild(successMessage);

        setTimeout(() => {
            successMessage.style.animation = 'slideOutRight 0.3s ease';
            setTimeout(() => {
                if (successMessage.parentNode) {
                    document.body.removeChild(successMessage);
                }
            }, 300);
        }, 2000);
    }
}

// 从历史记录加载
function loadFromHistory(historyId) {
    const historyItem = generationHistory.find(item => item.id == historyId);
    if (historyItem) {
        promptInput.value = historyItem.prompt;
        qualitySelect.value = historyItem.resolution;
        aspectRatioSelect.value = historyItem.aspectRatio;
        formatSelect.value = historyItem.format;

        // 滚动到输入区域
        promptInput.focus();
        promptInput.scrollIntoView({ behavior: 'smooth' });
    }
}

// 打开图片预览模态框
function openImageModal(imageUrl) {
    modalImage.src = imageUrl;
    imageModal.classList.add('active');
    document.body.style.overflow = 'hidden';
}

// 关闭图片预览模态框
function closeModal() {
    imageModal.classList.remove('active');
    document.body.style.overflow = '';
}

// 查看历史记录图片
function viewHistoryImage(imageUrl) {
    openImageModal(imageUrl);
}

// 下载历史记录图片
function downloadHistoryImage(imageUrl, historyId) {
    const link = document.createElement('a');
    link.href = imageUrl;
    link.download = `xiaohongshu-history-${historyId}.jpg`;
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

// 显示提示词模态框
function showPromptModal(index) {
    console.log('showPromptModal called with index:', index);
    console.log('generationHistory:', generationHistory);

    const item = generationHistory[index];
    if (!item) {
        console.error('No item found at index:', index);
        alert('找不到对应的历史记录');
        return;
    }

    if (!item.prompt) {
        console.error('No prompt found for item:', item);
        alert('该记录没有提示词信息');
        return;
    }

    console.log('Showing prompt for:', item.prompt);

    // 创建提示词模态框
    const promptModal = document.createElement('div');
    promptModal.className = 'prompt-modal active';
    promptModal.innerHTML = `
        <div class="prompt-modal-content">
            <div class="prompt-modal-header">
                <h3>图片提示词</h3>
                <button class="prompt-modal-close" onclick="closePromptModal()">×</button>
            </div>
            <div class="prompt-modal-body">
                <div class="prompt-text">${escapeHtml(item.prompt)}</div>
                <button class="btn btn-primary btn-copy" onclick="copyPrompt(${index})">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                        <path d="m5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                    </svg>
                    复制提示词
                </button>
            </div>
        </div>
    `;

    document.body.appendChild(promptModal);
    document.body.style.overflow = 'hidden';

    // ESC键关闭
    const handleEscape = (e) => {
        if (e.key === 'Escape') {
            closePromptModal();
            document.removeEventListener('keydown', handleEscape);
        }
    };
    document.addEventListener('keydown', handleEscape);

    // 点击背景关闭
    promptModal.addEventListener('click', function(e) {
        if (e.target === promptModal) {
            closePromptModal();
            document.removeEventListener('keydown', handleEscape);
        }
    });
}

// 关闭提示词模态框
function closePromptModal() {
    const promptModal = document.querySelector('.prompt-modal');
    if (promptModal) {
        promptModal.remove();
        document.body.style.overflow = '';
    }
}

// 复制提示词
function copyPrompt(index) {
    console.log('copyPrompt called with index:', index);

    const item = generationHistory[index];
    if (!item) {
        console.error('No item found at index:', index);
        alert('找不到对应的历史记录');
        return;
    }

    if (!item.prompt) {
        console.error('No prompt found for item:', item);
        alert('该记录没有提示词信息');
        return;
    }

    const prompt = item.prompt;
    console.log('Copying prompt:', prompt);

    // 找到复制按钮
    const copyBtn = document.querySelector('.btn-copy');
    if (!copyBtn) {
        console.error('找不到复制按钮');
        alert('找不到复制按钮');
        return;
    }

    const originalHTML = copyBtn.innerHTML;

    // 显示复制中状态
    copyBtn.innerHTML = `
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"></circle>
            <polyline points="12,6 12,12 16,14"></polyline>
        </svg>
        复制中...
    `;

    // 使用现代剪贴板API
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(prompt).then(() => {
            showCopySuccess(copyBtn, originalHTML);
        }).catch(err => {
            console.error('现代复制API失败:', err);
            fallbackCopy(prompt, copyBtn, originalHTML);
        });
    } else {
        // 降级方案
        fallbackCopy(prompt, copyBtn, originalHTML);
    }
}

// 显示复制成功状态
function showCopySuccess(copyBtn, originalHTML) {
    copyBtn.innerHTML = `
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="20,6 9,17 4,12"></polyline>
        </svg>
        已复制
    `;
    copyBtn.classList.add('btn-success');

    setTimeout(() => {
        copyBtn.innerHTML = originalHTML;
        copyBtn.classList.remove('btn-success');
    }, 2000);
}

// 降级复制方案
function fallbackCopy(text, copyBtn, originalHTML) {
    try {
        const textArea = document.createElement('textarea');
        textArea.value = text;
        textArea.style.position = 'fixed';
        textArea.style.opacity = '0';
        textArea.style.left = '-999999px';
        textArea.style.top = '-999999px';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();

        const successful = document.execCommand('copy');
        document.body.removeChild(textArea);

        if (successful) {
            showCopySuccess(copyBtn, originalHTML);
        } else {
            throw new Error('execCommand failed');
        }
    } catch (fallbackErr) {
        console.error('降级复制方案也失败:', fallbackErr);

        // 显示复制失败状态
        copyBtn.innerHTML = `
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
            复制失败
        `;
        copyBtn.classList.add('btn-error');

        setTimeout(() => {
            copyBtn.innerHTML = originalHTML;
            copyBtn.classList.remove('btn-error');
        }, 2000);

        alert('复制失败，请手动选择提示词内容进行复制');
    }
}

// 键盘事件 - ESC关闭模态框
document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') {
        if (imageModal.classList.contains('active')) {
            closeModal();
        }
        if (document.querySelector('.prompt-modal.active')) {
            closePromptModal();
        }
    }
});

// 工具函数
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function formatTime(timestamp) {
    const date = new Date(timestamp);
    const now = new Date();
    const diff = now - date;

    if (diff < 60000) { // 1分钟内
        return '刚刚';
    } else if (diff < 3600000) { // 1小时内
        return Math.floor(diff / 60000) + '分钟前';
    } else if (diff < 86400000) { // 1天内
        return Math.floor(diff / 3600000) + '小时前';
    } else if (diff < 604800000) { // 1周内
        return Math.floor(diff / 86400000) + '天前';
    } else {
        return date.toLocaleDateString('zh-CN');
    }
}