import { Component } from 'react';

// Shows a way out instead of a blank page if something unexpected breaks.
export default class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error(error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="center">
        <p>Something went wrong on this page.</p>
        <button onClick={() => window.location.assign('/')}>Go to the home page</button>
      </div>
    );
  }
}
