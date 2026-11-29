import { Component, type ReactNode } from 'react';
import { useLocation, useSearch } from 'wouter';
import { I18nProvider } from '../i18n';
import { ErrorScreen } from '../ui/ErrorScreen/ErrorScreen';

type Props = {
  children: ReactNode;
  /** A new value (the path with its query) clears the error: navigating away leaves it. */
  resetKey?: string;
  root?: boolean;
};
type State = { error: Error | null; key?: string };

/** A render crash shows the error screen in place of `children`; data and the queue stay as they are (OCT-582). */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, key: this.props.resetKey };

  static getDerivedStateFromError(thrown: unknown): Partial<State> {
    return {
      error: thrown instanceof Error ? thrown : new Error(String(thrown)),
    };
  }

  static getDerivedStateFromProps(props: Props, state: State) {
    return props.resetKey === state.key
      ? null
      : { error: null, key: props.resetKey };
  }

  componentDidCatch(error: unknown) {
    // Only the console: nothing leaves the device.
    console.error(error);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (!this.props.root)
      return (
        <ErrorScreen
          error={error}
          onRetry={() => this.setState({ error: null })}
        />
      );
    // Above every provider: its own dictionary, a reload to retry.
    return (
      <I18nProvider>
        <main className="page">
          <ErrorScreen error={error} root onRetry={() => location.reload()} />
        </main>
      </I18nProvider>
    );
  }
}

/** Inside the router: any navigation clears the error. */
export function ScreenBoundary({ children }: { children: ReactNode }) {
  const [path] = useLocation();
  const search = useSearch();
  return (
    <ErrorBoundary resetKey={`${path}?${search}`}>{children}</ErrorBoundary>
  );
}
