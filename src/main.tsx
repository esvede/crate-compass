import { render } from 'preact';
import { App } from './ui/App';
import { applyTheme, loadTheme } from './ui/theme';
import './ui/styles.css';

// Before the first paint, so a DJ who picked light does not get a black flash on every reload.
const chosen = loadTheme();
if (chosen !== null) applyTheme(chosen);

render(<App />, document.getElementById('app') as HTMLElement);
