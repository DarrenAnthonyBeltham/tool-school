'use client';

import { useEffect, useRef } from 'react';

export const TUTOR_3D_FOCUS_EVENT = 'tool-school:3d-focus';

export interface Tutor3dFocusDetail {
  nodeId: string;
  reason?: string;
  moduleId?: string | null;
}

export function dispatchTutor3dFocus(detail: Tutor3dFocusDetail): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.dispatchEvent(
    new CustomEvent<Tutor3dFocusDetail>(TUTOR_3D_FOCUS_EVENT, { detail })
  );
}

export function subscribeTutor3dFocus(
  listener: (detail: Tutor3dFocusDetail) => void
): () => void {
  if (typeof window === 'undefined') {
    return () => undefined;
  }

  const handler = (event: Event) => {
    const customEvent = event as CustomEvent<Tutor3dFocusDetail>;
    if (customEvent.detail && typeof customEvent.detail.nodeId === 'string') {
      listener(customEvent.detail);
    }
  };

  window.addEventListener(TUTOR_3D_FOCUS_EVENT, handler);
  return () => {
    window.removeEventListener(TUTOR_3D_FOCUS_EVENT, handler);
  };
}

export function useTutor3dFocusListener(
  onFocus: (detail: Tutor3dFocusDetail) => void
): void {
  const callbackRef = useRef(onFocus);
  callbackRef.current = onFocus;

  useEffect(() => {
    return subscribeTutor3dFocus((detail) => {
      callbackRef.current(detail);
    });
  }, []);
}
