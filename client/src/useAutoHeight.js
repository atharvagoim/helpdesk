import { useLayoutEffect, useRef } from 'react';

// Fits a textarea to its text, and again when its width changes. Past `max` pixels it scrolls.
// Put the returned ref on the textarea.
export function useAutoHeight(value, max) {
  const box = useRef(null);
  useLayoutEffect(() => {
    const el = box.current;
    let width;
    const fit = () => {
      width = el.offsetWidth;
      el.style.height = 'auto';
      el.style.overflowY = 'hidden'; // a scrollbar would narrow the text while measuring
      const height = el.scrollHeight + el.offsetHeight - el.clientHeight; // text plus borders
      el.style.height = `${Math.min(height, max)}px`;
      el.style.overflowY = height > max ? 'auto' : 'hidden';
    };
    fit();
    // On the next frame: resizing inside the observer itself is a browser error.
    let frame;
    const observer = new ResizeObserver(() => {
      if (el.offsetWidth === width) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });
    observer.observe(el);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [value, max]);
  return box;
}
