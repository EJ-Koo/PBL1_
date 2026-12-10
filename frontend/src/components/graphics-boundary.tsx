import { Component, type ReactNode } from 'react';

// A failed 3D canvas must not take the surrounding diary or its navigation with it.
export class GraphicsBoundary extends Component<{ children: ReactNode; onUnavailable?: () => void }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onUnavailable?.(); }
  render() { return this.state.failed ? null : this.props.children; }
}
