'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

export default function NavigationProgressBar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isNavigating, setIsNavigating] = useState(false);

  useEffect(() => {
    // When path or search changes, finish navigation state
    setIsNavigating(false);
  }, [pathname, searchParams]);

  useEffect(() => {
    let safetyTimer: ReturnType<typeof setTimeout> | null = null;

    // Listen for link clicks to provide instant navigation feedback
    const handleDocumentClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      const target = (e.target as Element | null)?.closest?.('a');
      if (
        target &&
        target.href &&
        target.href.startsWith(window.location.origin) &&
        !target.target &&
        !target.hasAttribute('download')
      ) {
        const nextUrl = new URL(target.href);
        if (nextUrl.pathname !== window.location.pathname || nextUrl.search !== window.location.search) {
          setIsNavigating(true);
          if (safetyTimer) clearTimeout(safetyTimer);
          safetyTimer = setTimeout(() => setIsNavigating(false), 8000);
        }
      }
    };

    document.addEventListener('click', handleDocumentClick, { capture: true });
    return () => {
      if (safetyTimer) clearTimeout(safetyTimer);
      document.removeEventListener('click', handleDocumentClick, { capture: true });
    };
  }, []);

  if (!isNavigating) return null;

  return (
    <div className="fixed top-0 left-0 right-0 h-[2.5px] z-[99999] pointer-events-none overflow-hidden bg-transparent">
      <div className="h-full bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-600 shadow-sm shadow-indigo-500/30 animate-[progress_1s_ease-in-out_infinite]" />
    </div>
  );
}
