import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles/tokens.css';
import './styles/app.css';
import './styles/classic.css';

const container = document.getElementById('root');
if (container === null) throw new Error('缺少 #root 挂载点');
createRoot(container).render(<App />);