import { Component } from 'react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error(error, info);
  }
  render() {
    if (this.state.error) {
      return (
        <div className="inspector">
          <div className="msg error">Algo deu errado neste painel: {String(this.state.error.message || this.state.error)}</div>
          <button className="wide" onClick={() => this.setState({ error: null })}>Tentar de novo</button>
        </div>
      );
    }
    return this.props.children;
  }
}
