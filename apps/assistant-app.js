import { escapeHtml } from '../ui/component.js';

/**
 * AI Assistant — the conversational chat interface to the local Assistant
 * (ai/assistant.js). Supports text input and, when available, voice input
 * via the Web Speech API (SpeechRecognition), plus quick-action chips for
 * common commands.
 */
export function registerAssistantApp(loader) {
  loader.register('assistant', {
    kind: 'app',
    title: 'Assistant IA',
    icon: '✨',
    singleton: true,
    factory: async (ctx) => buildAssistantApp(ctx),
  });
}

const QUICK_ACTIONS = ['ouvre le terminal', 'crée un dossier Projets', 'combien d\'espace disque est utilisé', 'organise mes téléchargements', 'aide'];

function buildAssistantApp(ctx) {
  const { assistant, windowManager, bus } = ctx;

  const root = document.createElement('div');
  root.className = 'app-assistant';
  root.innerHTML = `
    <div class="assistant-messages" id="assistant-messages">
      <div class="assistant-msg assistant-msg-ai">Bonjour ! Je suis ton assistant local. Je peux ouvrir des applications, gérer tes fichiers, faire des recherches et automatiser des tâches — tout cela sans jamais quitter ton navigateur. Comment puis-je t'aider ?</div>
    </div>
    <div class="assistant-quick-actions" id="assistant-quick">
      ${QUICK_ACTIONS.map((q) => `<button class="assistant-chip" data-q="${escapeHtml(q)}">${escapeHtml(q)}</button>`).join('')}
    </div>
    <div class="assistant-input-row">
      <button class="assistant-mic" id="assistant-mic" title="Dicter">🎤</button>
      <input class="assistant-input" id="assistant-input" placeholder="Écris ta demande…" autocomplete="off" />
      <button class="assistant-send" id="assistant-send">Envoyer</button>
    </div>
  `;

  const messagesEl = root.querySelector('#assistant-messages');
  const inputEl = root.querySelector('#assistant-input');

  function addMessage(text, who = 'ai') {
    const div = document.createElement('div');
    div.className = `assistant-msg assistant-msg-${who}`;
    div.textContent = text;
    messagesEl.appendChild(div);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  async function send(text) {
    if (!text.trim()) return;
    addMessage(text, 'user');
    inputEl.value = '';
    const thinking = document.createElement('div');
    thinking.className = 'assistant-msg assistant-msg-ai assistant-msg-thinking';
    thinking.textContent = '…';
    messagesEl.appendChild(thinking);
    messagesEl.scrollTop = messagesEl.scrollHeight;

    const result = await assistant.ask(text);
    thinking.remove();
    addMessage(result.reply, 'ai');
  }

  root.querySelector('#assistant-send').addEventListener('click', () => send(inputEl.value));
  inputEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(inputEl.value); });
  root.querySelectorAll('.assistant-chip').forEach((chip) => chip.addEventListener('click', () => send(chip.dataset.q)));

  const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
  const micBtn = root.querySelector('#assistant-mic');
  if (SpeechRecognitionCtor) {
    const recognizer = new SpeechRecognitionCtor();
    recognizer.lang = 'fr-FR';
    recognizer.continuous = false;
    recognizer.addEventListener('result', (e) => {
      const transcript = e.results[0][0].transcript;
      inputEl.value = transcript;
      send(transcript);
    });
    micBtn.addEventListener('click', () => {
      micBtn.classList.add('is-listening');
      recognizer.start();
    });
    recognizer.addEventListener('end', () => micBtn.classList.remove('is-listening'));
  } else {
    micBtn.disabled = true;
    micBtn.title = 'Reconnaissance vocale non disponible dans ce navigateur';
  }

  bus.on('ai:suggestion', ({ text }) => addMessage(`💡 ${text}`, 'ai'));

  windowManager.open({ title: 'Assistant IA', icon: '✨', appEl: root, width: 420, height: 560, appId: 'assistant' });
  return { send };
}
