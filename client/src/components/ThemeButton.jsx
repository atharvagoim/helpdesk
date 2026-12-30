import { useState } from 'react';
import Icon from './Icon.jsx';

// Switches between light and dark with one click. The choice is remembered in this browser.
export default function ThemeButton() {
  const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark');
  function toggle() {
    const next = dark ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch { /* works until the page is closed */ }
    setDark(!dark);
  }
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
  return <button className="bar-button theme-button" aria-label={label} title={label} onClick={toggle}><Icon name={dark ? 'sun' : 'moon'} /></button>;
}
