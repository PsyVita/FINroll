import { render } from 'preact';
import { App } from './ui/App';
import './ui/app.css';
// Bundled font (SIL OFL, listed in ASSETS.md). Only these two weights ship.
import '@fontsource/m-plus-rounded-1c/500.css';
import '@fontsource/m-plus-rounded-1c/800.css';

render(<App />, document.getElementById('app')!);
