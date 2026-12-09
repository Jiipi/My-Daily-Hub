import * as React from 'react';

type ViewTransitionComponent = React.ComponentType<{
  children: React.ReactNode;
  name?: string;
}>;

const ReactViewTransition = (
  React as unknown as { ViewTransition?: ViewTransitionComponent }
).ViewTransition;

export function ViewTransitionBoundary({ children }: { children: React.ReactNode }) {
  if (ReactViewTransition) {
    return <ReactViewTransition>{children}</ReactViewTransition>;
  }
  return <>{children}</>;
}
