import { render } from 'preact';
import { App } from './app/App';
import './app/theme.css';
import { initInstall } from './app/install';

render(<App />, document.getElementById('app')!);

initInstall();
