import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    let message = 'An unexpected error occurred while syncing with Firebase.';
    if (error instanceof Error) {
      try {
        const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
        if (parsed && typeof parsed.error === 'string') {
          if (parsed.error.toLowerCase().includes('quota')) {
            message =
              'Firebase daily usage quota was reached. Quota resets daily at midnight Pacific.';
          } else if (parsed.error.toLowerCase().includes('permission')) {
            message =
              'Access to this cloud record was denied by Firestore security rules. Please sign in again.';
          } else {
            message = parsed.error;
          }
        }
      } catch {
        message = error.message || message;
      }
    }
    return { hasError: true, message };
  }

  componentDidCatch(error: unknown) {
    console.error('ElectroTherm ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'grid',
            placeItems: 'center',
            padding: 24,
            background: '#171719',
            color: '#f7f4ec',
          }}
        >
          <div
            style={{
              maxWidth: 480,
              width: '100%',
              background: '#1f1f22',
              border: '1px solid rgba(247,244,236,.18)',
              borderRadius: 16,
              padding: 28,
            }}
          >
            <div
              style={{
                font: '500 11px/1.3 "DM Mono", ui-monospace, monospace',
                letterSpacing: '.1em',
                textTransform: 'uppercase',
                color: '#ff6738',
                marginBottom: 10,
              }}
            >
              ELECTROTHERM / RECOVERY
            </div>
            <h2 style={{ margin: '0 0 10px', fontSize: 24, letterSpacing: '-.04em' }}>
              Something interrupted the workspace.
            </h2>
            <p style={{ margin: '0 0 20px', color: 'rgba(247,244,236,.72)', fontSize: 14, lineHeight: 1.55 }}>
              {this.state.message}
            </p>
            <button
              type="button"
              className="run"
              onClick={() => this.setState({ hasError: false, message: '' })}
            >
              <span>Return to Thermal Lab</span>
              <span>↺</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
