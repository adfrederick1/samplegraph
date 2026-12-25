import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: string | null;
}

export class GraphErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error: error.message };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Graph render failed", error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="graph-status error">
          Graph error: {this.state.error}
        </div>
      );
    }
    return this.props.children;
  }
}