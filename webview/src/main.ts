import './styles/global.css';
import './styles/theme.css';
import './styles/layout.css';
import { App } from './App';
import { VsCodeBridge } from './services/VsCodeBridge';

function bootstrap(): void {
  const bridge = new VsCodeBridge();
  window.addEventListener('error', (event) => bridge.reportError(event.error ?? event.message));
  window.addEventListener('unhandledrejection', (event) => bridge.reportError(event.reason));

  const root = document.getElementById('app');
  if (!root) {
    bridge.reportError(new Error('Webview root element #app not found'));
    return;
  }
  new App(root, bridge).start();
}

bootstrap();
