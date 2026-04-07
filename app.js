/* =============================================================
   app.js — ChatBot Frontend (Vanilla JS, ES6+)
   ============================================================= */

'use strict';

// ── Wait for DOM ──────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {

  // ──────────────────────────────────────────────────────────
  // 1. ELEMENT REFERENCES
  // ──────────────────────────────────────────────────────────
  const appShell          = document.getElementById('appShell');
  const sidebar           = document.getElementById('sidebar');
  const sidebarToggle     = document.getElementById('sidebarToggle');
  const sidebarToggleMobile = document.getElementById('sidebarToggleMobile');
  const newChatBtn        = document.getElementById('newChatBtn');
  const chatList          = document.getElementById('chatList');
  const chatSearch        = document.getElementById('chatSearch');
  const settingsBtn       = document.getElementById('settingsBtn');

  const chatViewport      = document.getElementById('chatViewport');
  const emptyState        = document.getElementById('emptyState');
  const messageThread     = document.getElementById('messageThread');
  const stopGenerationBar = document.getElementById('stopGenerationBar');
  const stopBtn           = document.getElementById('stopBtn');

  const userInput         = document.getElementById('userInput');
  const sendBtn           = document.getElementById('sendBtn');
  const attachBtn         = document.getElementById('attachBtn');

  const modalOverlay           = document.getElementById('modalOverlay');
  const modalClose             = document.getElementById('modalClose');
  const saveSettingsBtn        = document.getElementById('saveSettingsBtn');
  const apiKeyInput            = document.getElementById('apiKeyInput');
  const ollamaUrlInput         = document.getElementById('ollamaUrlInput');
  const modelSelect            = document.getElementById('modelSelect');
  const ollamaInstalledOptgroup = document.getElementById('ollamaInstalledOptgroup');
  const ollamaAvailableOptgroup = document.getElementById('ollamaAvailableOptgroup');
  const ollamaModelStatus      = document.getElementById('ollamaModelStatus');
  const refreshModelsBtn       = document.getElementById('refreshModelsBtn');
  const refreshModelsIcon      = document.getElementById('refreshModelsIcon');
  const themeToggle            = document.getElementById('themeToggle');
  const themeToggleTop    = document.getElementById('themeToggleTop');
  const themeIconTop      = document.getElementById('themeIconTop');
  const revealApiKey      = document.getElementById('revealApiKey');
  const eyeIcon           = document.getElementById('eyeIcon');
  const topbarModelLabel  = document.getElementById('topbarModelLabel');
  const examplePrompts    = document.getElementById('examplePrompts');

  // Mobile backdrop
  const mobileBackdrop = createMobileBackdrop();

  // ──────────────────────────────────────────────────────────
  // 2. APPLICATION STATE
  // ──────────────────────────────────────────────────────────
  let conversations = [];       // [{id, title, messages: [{role,content}]}]
  let activeChatId  = null;
  let streamInterval = null;    // active setInterval for streaming
  let isStreaming    = false;

  const settings = {
    apiKey:    '',
    ollamaUrl: 'http://localhost:11434',
    model:     'ollama/llama3.2',
    theme:     'dark',
  };

  // ──────────────────────────────────────────────────────────
  // 3. PERSISTENCE (localStorage)
  // ──────────────────────────────────────────────────────────
  function saveState() {
    try {
      localStorage.setItem('chatbot_conversations', JSON.stringify(conversations));
      localStorage.setItem('chatbot_activeChatId',  activeChatId || '');
      localStorage.setItem('chatbot_settings', JSON.stringify({
        ollamaUrl: settings.ollamaUrl,
        model:     settings.model,
        theme:     settings.theme,
        // Do NOT persist apiKey in plaintext — user can re-enter each session
      }));
    } catch (_) { /* storage might be full */ }
  }

  function loadState() {
    try {
      const convRaw = localStorage.getItem('chatbot_conversations');
      if (convRaw) conversations = JSON.parse(convRaw);

      const settRaw = localStorage.getItem('chatbot_settings');
      if (settRaw) {
        const s = JSON.parse(settRaw);
        settings.ollamaUrl = s.ollamaUrl || settings.ollamaUrl;
        settings.model     = s.model     || settings.model;
        settings.theme     = s.theme     || settings.theme;
      }

      activeChatId = localStorage.getItem('chatbot_activeChatId') || null;
      if (activeChatId && !conversations.find(c => c.id === activeChatId)) {
        activeChatId = null;
      }
    } catch (_) { /* ignore */ }
  }

  // ──────────────────────────────────────────────────────────
  // 4. THEME
  // ──────────────────────────────────────────────────────────
  function applyTheme(theme) {
    settings.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);

    // Swap highlight.js stylesheet
    const hljsLink = document.getElementById('hljs-theme');
    if (hljsLink) {
      hljsLink.href = theme === 'dark'
        ? 'vendor/github-dark.min.css'
        : 'vendor/github.min.css';
    }

    // Sync controls
    themeToggle.checked = (theme === 'dark');
    themeIconTop.className = theme === 'dark' ? 'ph ph-sun' : 'ph ph-moon';
    saveState();
  }

  function toggleTheme() {
    applyTheme(settings.theme === 'dark' ? 'light' : 'dark');
  }

  // ──────────────────────────────────────────────────────────
  // 5. MARKED.JS + HIGHLIGHT.JS SETUP
  // ──────────────────────────────────────────────────────────
  // Custom renderer to wrap code blocks
  const renderer = new marked.Renderer();

  renderer.code = function(code, language) {
    const lang = (language || 'plaintext').trim().toLowerCase();
    let highlighted;
    try {
      highlighted = hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
    } catch (_) {
      highlighted = hljs.highlightAuto(code).value;
    }
    return `<div class="code-block-wrapper">
      <div class="code-block-header">
        <span class="code-block-lang">${escapeHtml(lang)}</span>
        <button class="code-block-copy" onclick="copyCode(this)" title="Copy code">
          <i class="ph ph-copy"></i><span>Copy</span>
        </button>
      </div>
      <pre><code class="hljs language-${escapeHtml(lang)}">${highlighted}</code></pre>
    </div>`;
  };

  marked.setOptions({
    renderer,
    breaks: true,
    gfm: true,
  });

  /**
   * Render markdown string → safe HTML string.
   * @param {string} text
   * @returns {string}
   */
  function renderMarkdown(text) {
    try {
      return marked.parse(text || '');
    } catch (_) {
      return escapeHtml(text);
    }
  }

  // ──────────────────────────────────────────────────────────
  // 6. UTILITY HELPERS
  // ──────────────────────────────────────────────────────────
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function generateId() {
    return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  }

  function scrollToBottom(smooth = true) {
    chatViewport.scrollTo({
      top: chatViewport.scrollHeight,
      behavior: smooth ? 'smooth' : 'instant',
    });
  }

  function createMobileBackdrop() {
    const el = document.createElement('div');
    el.className = 'mobile-backdrop';
    el.addEventListener('click', closeMobileSidebar);
    document.body.appendChild(el);
    return el;
  }

  // ──────────────────────────────────────────────────────────
  // 7. SIDEBAR
  // ──────────────────────────────────────────────────────────
  function isMobile() { return window.innerWidth <= 768; }

  function toggleSidebar() {
    if (isMobile()) {
      toggleMobileSidebar();
    } else {
      sidebar.classList.toggle('collapsed');
      saveState();
    }
  }

  function toggleMobileSidebar() {
    const open = sidebar.classList.toggle('mobile-open');
    mobileBackdrop.classList.toggle('visible', open);
  }

  function closeMobileSidebar() {
    sidebar.classList.remove('mobile-open');
    mobileBackdrop.classList.remove('visible');
  }

  sidebarToggle.addEventListener('click', toggleSidebar);
  sidebarToggleMobile.addEventListener('click', toggleMobileSidebar);

  // ──────────────────────────────────────────────────────────
  // 8. CHAT MANAGEMENT
  // ──────────────────────────────────────────────────────────
  function createNewChat() {
    const chat = {
      id: generateId(),
      title: 'New conversation',
      messages: [],
      createdAt: Date.now(),
    };
    conversations.unshift(chat);
    activeChatId = chat.id;
    renderChatList();
    renderActiveChat();
    saveState();
    if (isMobile()) closeMobileSidebar();
    return chat;
  }

  function getActiveChat() {
    return conversations.find(c => c.id === activeChatId) || null;
  }

  function switchToChat(id) {
    if (isStreaming) stopStream();
    activeChatId = id;
    renderChatList();
    renderActiveChat();
    saveState();
    if (isMobile()) closeMobileSidebar();
  }

  function deleteChat(id, e) {
    e.stopPropagation();
    conversations = conversations.filter(c => c.id !== id);
    if (activeChatId === id) {
      activeChatId = conversations.length ? conversations[0].id : null;
      renderActiveChat();
    }
    renderChatList();
    saveState();
  }

  function updateChatTitle(chat, firstUserMessage) {
    const words = firstUserMessage.trim().split(/\s+/).slice(0, 8).join(' ');
    chat.title = words.length > 50 ? words.slice(0, 50) + '…' : words;
    renderChatList();
    saveState();
  }

  // ──────────────────────────────────────────────────────────
  // 9. RENDER CHAT LIST (SIDEBAR)
  // ──────────────────────────────────────────────────────────
  function renderChatList(filter = '') {
    chatList.innerHTML = '';
    const filtered = filter
      ? conversations.filter(c => c.title.toLowerCase().includes(filter.toLowerCase()))
      : conversations;

    filtered.forEach(chat => {
      const li = document.createElement('li');
      li.className = 'chat-list-item' + (chat.id === activeChatId ? ' active' : '');
      li.dataset.id = chat.id;

      const icon = document.createElement('i');
      icon.className = 'ph ph-chat-circle-text';

      const title = document.createElement('span');
      title.className = 'chat-list-item-title';
      title.textContent = chat.title;

      const delBtn = document.createElement('button');
      delBtn.className = 'chat-list-item-delete btn-icon';
      delBtn.title = 'Delete chat';
      delBtn.innerHTML = '<i class="ph ph-trash"></i>';
      delBtn.addEventListener('click', (e) => deleteChat(chat.id, e));

      li.append(icon, title, delBtn);
      li.addEventListener('click', () => switchToChat(chat.id));
      chatList.appendChild(li);
    });
  }

  // ──────────────────────────────────────────────────────────
  // 10. RENDER ACTIVE CHAT
  // ──────────────────────────────────────────────────────────
  function renderActiveChat() {
    messageThread.innerHTML = '';
    const chat = getActiveChat();

    if (!chat || chat.messages.length === 0) {
      emptyState.classList.remove('hidden');
    } else {
      emptyState.classList.add('hidden');
      chat.messages.forEach(msg => {
        appendMessageToDOM(msg.role, msg.content, false);
      });
      scrollToBottom(false);
    }

    updateTopbarLabel();
  }

  function updateTopbarLabel() {
    const modelName = settings.model.split('/').pop();
    topbarModelLabel.textContent = modelName || 'ChatBot';
  }

  // ──────────────────────────────────────────────────────────
  // 11. APPEND MESSAGE TO DOM
  // ──────────────────────────────────────────────────────────
  /**
   * Append a message row to the thread.
   * @param {'user'|'assistant'} role
   * @param {string} content — raw markdown/plain text
   * @param {boolean} animate — whether to animate in
   * @returns {HTMLElement} the .message-content element (for streaming updates)
   */
  function appendMessageToDOM(role, content, animate = true) {
    emptyState.classList.add('hidden');

    const row = document.createElement('div');
    row.className = `message-row message-row--${role}${animate ? '' : ''}`;

    if (role === 'assistant') {
      const avatar = document.createElement('div');
      avatar.className = 'message-avatar';
      avatar.innerHTML = '<i class="ph ph-robot"></i>';
      row.appendChild(avatar);
    }

    const bubble = document.createElement('div');
    bubble.className = 'message-bubble';

    const contentEl = document.createElement('div');
    contentEl.className = 'message-content';
    contentEl.innerHTML = role === 'user'
      ? escapeHtml(content).replace(/\n/g, '<br>')
      : renderMarkdown(content);

    bubble.appendChild(contentEl);

    // Message actions bar (copy whole message)
    if (role === 'assistant') {
      const actionsEl = document.createElement('div');
      actionsEl.className = 'message-actions';
      actionsEl.innerHTML = `
        <button class="message-action-btn" title="Copy message" onclick="copyMessageContent(this)">
          <i class="ph ph-copy"></i> Copy
        </button>`;
      bubble.appendChild(actionsEl);
    }

    row.appendChild(bubble);
    messageThread.appendChild(row);

    if (animate) scrollToBottom();

    return contentEl;
  }

  // ──────────────────────────────────────────────────────────
  // 12. STREAMING SIMULATION
  // ──────────────────────────────────────────────────────────
  const DUMMY_RESPONSES = [
    `Sure! Here's a breakdown:

## Key Points

- **Markdown** is rendered in real time as tokens arrive.
- Code blocks include a **language label** and a **copy button**.
- The stream can be stopped at any time with the **Stop** button.

### Example Code

\`\`\`python
def greet(name: str) -> str:
    """Return a greeting string."""
    return f"Hello, {name}! 👋"

# Usage
print(greet("World"))
\`\`\`

> *"Any sufficiently advanced technology is indistinguishable from magic."*
> — Arthur C. Clarke

Let me know if you'd like more detail on any of the above points!`,

    `Great question! Here's what I know:

## Overview

There are three main pillars to consider:

1. **Performance** — optimise early, measure often.
2. **Readability** — code is read far more than it is written.
3. **Maintainability** — future you will thank present you.

\`\`\`javascript
// A simple memoization helper
function memoize(fn) {
  const cache = new Map();
  return function(...args) {
    const key = JSON.stringify(args);
    if (cache.has(key)) return cache.get(key);
    const result = fn.apply(this, args);
    cache.set(key, result);
    return result;
  };
}
\`\`\`

Feel free to ask follow-up questions!`,

    `Here's a quick poem for you:

---

*The ocean at night is a mirror of stars,*
*its waves whispering secrets to moonlit shores.*
*The salt on the breeze is a mother's soft sigh,*
*the deep holding dreams between earth and sky.*

---

I hope that sparks some inspiration! 🌊`,

    `Absolutely! Let me explain that step by step.

## Quantum Computing — A Simple Explanation

Classical computers store information as **bits** — either 0 or 1.

Quantum computers use **qubits**, which can be *both* 0 and 1 at the same time thanks to a property called **superposition**.

### Why does this matter?

| Feature | Classical | Quantum |
|---|---|---|
| Basic unit | Bit (0 or 1) | Qubit (0, 1, or both) |
| Parallelism | Sequential | Exponential |
| Best for | General tasks | Optimisation, cryptography, simulation |

> Quantum computers aren't faster at *everything* — they shine in specific problem domains.`,
  ];

  function getRandomResponse() {
    return DUMMY_RESPONSES[Math.floor(Math.random() * DUMMY_RESPONSES.length)];
  }

  /**
   * Simulate streaming an AI response word-by-word.
   * @param {string} fullText — the complete response text
   * @param {HTMLElement} contentEl — the .message-content element to update
   * @param {Function} onDone — callback when streaming completes
   */
  function streamResponse(fullText, contentEl, onDone) {
    const words = fullText.split(/(\s+)/);  // keep whitespace tokens
    let index = 0;
    let accumulated = '';

    // Show typing cursor
    const cursor = document.createElement('span');
    cursor.className = 'typing-cursor';
    contentEl.appendChild(cursor);

    isStreaming = true;
    stopGenerationBar.classList.add('visible');

    streamInterval = setInterval(() => {
      if (index >= words.length) {
        clearInterval(streamInterval);
        streamInterval = null;
        isStreaming = false;
        stopGenerationBar.classList.remove('visible');
        // Remove cursor, do final render
        cursor.remove();
        contentEl.innerHTML = renderMarkdown(accumulated);
        onDone(accumulated);
        return;
      }

      // Append next token(s) — slightly chunky to look more natural
      const chunkSize = Math.floor(Math.random() * 2) + 1;
      for (let i = 0; i < chunkSize && index < words.length; i++, index++) {
        accumulated += words[index];
      }

      // Re-render markdown on each update, keep cursor at end
      contentEl.innerHTML = renderMarkdown(accumulated);
      contentEl.appendChild(cursor);

      scrollToBottom();
    }, 30);
  }

  function stopStream() {
    if (streamInterval) {
      clearInterval(streamInterval);
      streamInterval = null;
    }
    isStreaming = false;
    stopGenerationBar.classList.remove('visible');
  }

  // ──────────────────────────────────────────────────────────
  // 13. SEND MESSAGE
  // ──────────────────────────────────────────────────────────
  function handleSendMessage(prompt) {
    prompt = prompt.trim();
    if (!prompt || isStreaming) return;

    // Ensure an active chat exists
    let chat = getActiveChat();
    if (!chat) {
      chat = createNewChat();
    }

    // Update title from first user message
    if (chat.messages.length === 0) {
      updateChatTitle(chat, prompt);
    }

    // 1. Add user message to state + DOM
    chat.messages.push({ role: 'user', content: prompt });
    appendMessageToDOM('user', prompt);
    saveState();

    // 2. Clear input
    userInput.value = '';
    autoResizeTextarea();
    sendBtn.disabled = true;

    // 3. Create assistant message container
    const assistantContentEl = appendMessageToDOM('assistant', '', true);

    // 4. Stream dummy response
    const responseText = getRandomResponse();

    streamResponse(responseText, assistantContentEl, (finalText) => {
      // 5. Persist completed assistant message
      chat.messages.push({ role: 'assistant', content: finalText });
      saveState();
    });
  }

  // ──────────────────────────────────────────────────────────
  // 14. INPUT AREA
  // ──────────────────────────────────────────────────────────
  function autoResizeTextarea() {
    userInput.style.height = 'auto';
    const maxH = parseInt(getComputedStyle(document.documentElement)
      .getPropertyValue('--input-max-height'), 10) || 200;
    userInput.style.height = Math.min(userInput.scrollHeight, maxH) + 'px';
  }

  userInput.addEventListener('input', () => {
    autoResizeTextarea();
    sendBtn.disabled = userInput.value.trim().length === 0;
  });

  userInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!sendBtn.disabled) {
        handleSendMessage(userInput.value);
      }
    }
  });

  sendBtn.addEventListener('click', () => {
    handleSendMessage(userInput.value);
  });

  attachBtn.addEventListener('click', () => {
    // Placeholder: file attachment not wired to a real API
    alert('File attachment is not yet connected to a backend. Add your API logic in app.js.');
  });

  // ──────────────────────────────────────────────────────────
  // 15. STOP BUTTON
  // ──────────────────────────────────────────────────────────
  stopBtn.addEventListener('click', stopStream);

  // ──────────────────────────────────────────────────────────
  // 16. NEW CHAT BUTTON
  // ──────────────────────────────────────────────────────────
  newChatBtn.addEventListener('click', () => {
    if (isStreaming) stopStream();
    createNewChat();
  });

  // ──────────────────────────────────────────────────────────
  // 17. EXAMPLE PROMPTS
  // ──────────────────────────────────────────────────────────
  examplePrompts.querySelectorAll('.example-prompt-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const prompt = btn.dataset.prompt;
      if (prompt) handleSendMessage(prompt);
    });
  });

  // ──────────────────────────────────────────────────────────
  // 18. CHAT SEARCH
  // ──────────────────────────────────────────────────────────
  chatSearch.addEventListener('input', (e) => {
    renderChatList(e.target.value);
  });

  // ──────────────────────────────────────────────────────────
  // 19. SETTINGS MODAL
  // ──────────────────────────────────────────────────────────

  // Curated list of popular Ollama models available to pull from ollama.com/library
  const OLLAMA_POPULAR_MODELS = [
    { name: 'llama3.2',          label: 'Llama 3.2'          },
    { name: 'llama3.1',          label: 'Llama 3.1'          },
    { name: 'llama3',            label: 'Llama 3'            },
    { name: 'mistral',           label: 'Mistral'            },
    { name: 'mistral-nemo',      label: 'Mistral Nemo'       },
    { name: 'gemma3',            label: 'Gemma 3'            },
    { name: 'gemma2',            label: 'Gemma 2'            },
    { name: 'phi4',              label: 'Phi 4'              },
    { name: 'phi3',              label: 'Phi 3'              },
    { name: 'codellama',         label: 'Code Llama'         },
    { name: 'qwen2.5',           label: 'Qwen 2.5'           },
    { name: 'qwen2.5-coder',     label: 'Qwen 2.5 Coder'     },
    { name: 'deepseek-r1',       label: 'DeepSeek R1'        },
    { name: 'deepseek-coder-v2', label: 'DeepSeek Coder V2'  },
    { name: 'starcoder2',        label: 'StarCoder 2'        },
    { name: 'llava',             label: 'LLaVA'              },
    { name: 'nomic-embed-text',  label: 'Nomic Embed Text'   },
  ];

  /**
   * Fetch locally installed Ollama models from /api/tags and rebuild the
   * two Ollama optgroups inside modelSelect.
   * @param {string} baseUrl - Ollama base URL to query
   */
  async function fetchAndPopulateOllamaModels(baseUrl) {
    // Show loading state
    refreshModelsIcon.classList.add('spinning');
    ollamaModelStatus.textContent = 'Connecting to Ollama…';
    ollamaModelStatus.className = 'form-hint';
    ollamaInstalledOptgroup.innerHTML = '';
    ollamaAvailableOptgroup.innerHTML = '';

    let installedNames = new Set(); // bare names like "llama3.2"

    try {
      const url = baseUrl.replace(/\/$/, '') + '/api/tags';
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const models = Array.isArray(data.models) ? data.models : [];

      // Populate installed group
      models.forEach(m => {
        const fullName = m.name || m.model || '';
        if (!fullName) return;
        const opt = document.createElement('option');
        opt.value = 'ollama/' + fullName;
        // Strip the ":latest" tag for a cleaner label
        const label = fullName.endsWith(':latest')
          ? fullName.slice(0, -7)
          : fullName;
        opt.textContent = label;
        ollamaInstalledOptgroup.appendChild(opt);

        // Track bare base name (before any colon) for deduplication below
        installedNames.add(fullName.split(':')[0]);
      });

      const count = models.length;
      if (count === 0) {
        ollamaModelStatus.textContent = 'Connected — no models installed yet.';
      } else {
        ollamaModelStatus.textContent =
          `Connected — ${count} model${count !== 1 ? 's' : ''} installed.`;
      }
      ollamaModelStatus.className = 'form-hint form-hint--success';
    } catch (_) {
      ollamaModelStatus.textContent =
        'Could not reach Ollama. Is it running at ' + baseUrl + '?';
      ollamaModelStatus.className = 'form-hint form-hint--error';
    }

    // Populate "available to download" group — exclude already-installed models
    OLLAMA_POPULAR_MODELS.forEach(m => {
      if (installedNames.has(m.name)) return;
      const opt = document.createElement('option');
      opt.value = 'ollama/' + m.name;
      opt.textContent = m.label + ' — pull to use';
      ollamaAvailableOptgroup.appendChild(opt);
    });

    refreshModelsIcon.classList.remove('spinning');

    // Re-select the saved model if possible
    const saved = settings.model;
    // Try exact match first, then match ignoring ":latest" suffix
    let target = modelSelect.querySelector(`option[value="${CSS.escape(saved)}"]`);
    if (!target && saved.startsWith('ollama/')) {
      const base = 'ollama/' + saved.replace(/^ollama\//, '').split(':')[0];
      target = modelSelect.querySelector(`option[value="${CSS.escape(base)}"]`) ||
               modelSelect.querySelector(`option[value^="${CSS.escape(base + ':')}"]`);
    }
    if (target) target.selected = true;
  }

  function openModal() {
    // Sync form with current settings
    apiKeyInput.value    = settings.apiKey || '';
    ollamaUrlInput.value = settings.ollamaUrl;
    themeToggle.checked  = settings.theme === 'dark';
    modalOverlay.classList.add('open');

    // Fetch Ollama models (async — populates optgroups and re-selects model)
    fetchAndPopulateOllamaModels(settings.ollamaUrl);
  }

  function closeModal() {
    modalOverlay.classList.remove('open');
  }

  function saveSettings() {
    settings.apiKey    = apiKeyInput.value.trim();
    settings.ollamaUrl = ollamaUrlInput.value.trim() || 'http://localhost:11434';
    settings.model     = modelSelect.value;
    applyTheme(themeToggle.checked ? 'dark' : 'light');
    updateTopbarLabel();
    closeModal();
    saveState();
  }

  settingsBtn.addEventListener('click', openModal);
  modalClose.addEventListener('click', closeModal);
  saveSettingsBtn.addEventListener('click', saveSettings);

  // Refresh Ollama models using the URL currently typed in the input
  refreshModelsBtn.addEventListener('click', () => {
    const url = ollamaUrlInput.value.trim() || settings.ollamaUrl;
    fetchAndPopulateOllamaModels(url);
  });

  modalOverlay.addEventListener('click', (e) => {
    if (e.target === modalOverlay) closeModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalOverlay.classList.contains('open')) closeModal();
  });

  // Theme toggle inside modal (live preview)
  themeToggle.addEventListener('change', () => {
    applyTheme(themeToggle.checked ? 'dark' : 'light');
  });

  // Reveal/hide API key
  revealApiKey.addEventListener('click', () => {
    const isPassword = apiKeyInput.type === 'password';
    apiKeyInput.type = isPassword ? 'text' : 'password';
    eyeIcon.className = isPassword ? 'ph ph-eye-slash' : 'ph ph-eye';
  });

  // ──────────────────────────────────────────────────────────
  // 20. TOP BAR THEME TOGGLE
  // ──────────────────────────────────────────────────────────
  themeToggleTop.addEventListener('click', toggleTheme);

  // ──────────────────────────────────────────────────────────
  // 21. GLOBAL HANDLERS (called from inline onclick in HTML)
  // ──────────────────────────────────────────────────────────

  /**
   * Copy code from a code block's copy button.
   * @param {HTMLButtonElement} btn
   */
  window.copyCode = function(btn) {
    const wrapper  = btn.closest('.code-block-wrapper');
    const codeEl   = wrapper ? wrapper.querySelector('pre code') : null;
    const text     = codeEl ? codeEl.innerText : '';
    copyToClipboard(text, btn, btn.querySelector('span'));
  };

  /**
   * Copy the full text content of an assistant message.
   * @param {HTMLButtonElement} btn
   */
  window.copyMessageContent = function(btn) {
    const bubble  = btn.closest('.message-bubble');
    const contentEl = bubble ? bubble.querySelector('.message-content') : null;
    const text    = contentEl ? contentEl.innerText : '';
    copyToClipboard(text, btn, btn);
  };

  function copyToClipboard(text, btn, labelEl) {
    if (!navigator.clipboard) {
      // Fallback for non-secure contexts
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity  = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      showCopiedFeedback(btn, labelEl);
      return;
    }
    navigator.clipboard.writeText(text).then(() => {
      showCopiedFeedback(btn, labelEl);
    }).catch(() => { /* silently ignore permission errors */ });
  }

  function showCopiedFeedback(btn, labelEl) {
    const originalHTML = btn.innerHTML;
    btn.innerHTML = '<i class="ph ph-check"></i><span>Copied!</span>';
    btn.style.color = '#4ade80';
    setTimeout(() => {
      btn.innerHTML = originalHTML;
      btn.style.color = '';
    }, 1800);
  }

  // ──────────────────────────────────────────────────────────
  // 22. INITIALISE
  // ──────────────────────────────────────────────────────────
  function init() {
    loadState();
    applyTheme(settings.theme);

    // Render sidebar
    renderChatList();

    // Render active chat (or empty state)
    if (activeChatId) {
      renderActiveChat();
    } else {
      emptyState.classList.remove('hidden');
    }

    updateTopbarLabel();

    // Focus input
    userInput.focus();
  }

  init();
});
