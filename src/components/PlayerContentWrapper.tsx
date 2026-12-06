'use client';

import React from 'react';
import { useSidebar } from '@/context/SidebarContext';

export default function PlayerContentWrapper({ children }: { children: React.ReactNode }) {
  const { isPlayerPortal, isCollapsed } = useSidebar();

  if (!isPlayerPortal) {
    return <>{children}</>;
  }

  // Consistent desktop side navigation padding for both logged-in and guest players
  return (
    <div
      className={`min-h-[calc(100vh-4rem)] w-full min-w-0 max-w-full overflow-x-hidden flex flex-col transition-[padding] duration-200 ${
        isCollapsed ? 'md:pl-16' : 'md:pl-48'
      }`}
    >
      {children}
    </div>
  );
}
