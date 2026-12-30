import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import SignInForm from '../components/SignInForm.jsx';
import ThemeButton from '../components/ThemeButton.jsx';

const TOPICS = ['Billing', 'Shipping', 'Technical', 'Account', 'General'];

// Fine curved lines over the coloured glow, each one a little further along.
const RIGHT = Array.from({ length: 22 }, (_, i) => `M${120 + i * 17} -20C${330 + i * 14} 190 ${-10 + i * 19} 380 ${130 + i * 17} 820`);
const LEFT = Array.from({ length: 20 }, (_, i) => `M-20 ${70 + i * 19}C130 ${20 + i * 21} 290 ${150 + i * 15} 620 ${250 + i * 17}`);
const Waves = ({ side, box, lines }) => (
  <svg className={`waves waves-${side}`} viewBox={box} preserveAspectRatio="none" aria-hidden="true">{lines.map((d) => <path key={d} d={d} />)}</svg>
);

// What visitors see before they sign in: what this is, and the form to get started.
export default function Landing({ onSignedIn }) {
  const [register, setRegister] = useState(false);
  const form = useRef(null);
  function start(asNew) {
    setRegister(asNew);
    form.current.elements.email.focus();
  }

  return (
    <div className="landing">
      <div className="hero-card">
        <Waves side="right" box="0 0 480 800" lines={RIGHT} />
        <Waves side="left" box="0 0 600 460" lines={LEFT} />
        <header className="landing-bar">
          <Link className="brand" to="/"><span className="logo"><Icon name="headset" size={22} /></span>HelpDesk</Link>
          <ThemeButton />
          <button className="landing-button quiet" onClick={() => start(false)}>Log in</button>
          <button className="landing-button" onClick={() => start(true)}>Sign up</button>
        </header>
        <main className="landing-hero">
          <div className="landing-text">
            <h1>Customer Support<br />For <em>Faster Answers</em>.</h1>
            <p>Ask, track and solve every problem in one place, with AI that helps your team reply to the right person first.</p>
            <div className="landing-actions">
              <button className="landing-button" onClick={() => start(true)}>Get started<Icon name="arrow" size={18} /></button>
            </div>
            <div className="landing-topics">
              <p>One place for every kind of question</p>
              <ul>{TOPICS.map((t) => <li key={t}><Icon name={t} />{t}</li>)}</ul>
            </div>
          </div>
          <SignInForm register={register} setRegister={setRegister} form={form} onSignedIn={onSignedIn} />
        </main>
      </div>
    </div>
  );
}
