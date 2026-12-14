import React from 'react';
import { Home, Compass, MessageSquare, User } from 'lucide-react';

export function BottomNav({ activeTab, onChange, hasInboxDot = true }) {
  const isExplore = activeTab === 'explore';

  const tabs = [
    { id: 'home', label: 'Home', Icon: Home },
    { id: 'explore', label: 'Explore', Icon: Compass },
    { id: 'inbox', label: 'Inbox', Icon: MessageSquare, showDot: hasInboxDot },
    { id: 'profile', label: 'Profile', Icon: User },
  ];

  return (
    <nav
      aria-label="Bottom navigation"
      className={`fixed bottom-0 left-0 right-0 z-40 safe-bottom transition-colors duration-200 ${
        isExplore
          ? 'bg-black text-white border-t border-white/15'
          : 'bg-white text-black border-t border-zinc-200'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-md md:max-w-lg items-center justify-around px-2">
        {tabs.map(({ id, label, Icon, showDot }) => {
          const isActive = activeTab === id;
          const activeColor = isExplore ? 'text-white' : 'text-black';
          const inactiveColor = isExplore ? 'text-zinc-400' : 'text-zinc-400';

          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
              className={`relative flex flex-1 flex-col items-center justify-center gap-1 py-1.5 transition-transform active:scale-95 ${
                isActive ? activeColor : inactiveColor
              }`}
            >
              <div className="relative">
                <Icon
                  size={23}
                  strokeWidth={isActive ? 2.4 : 1.8}
                  fill={isActive ? 'currentColor' : 'none'}
                />
                {showDot && (
                  <span
                    aria-label="Unread notifications"
                    className="absolute -right-1 -top-0.5 h-2.5 w-2.5 rounded-full bg-[#FE2C55] ring-2 ring-white"
                    style={isExplore ? { boxShadow: '0 0 0 2px #000' } : undefined}
                  />
                )}
              </div>
              <span
                className={`text-[11px] leading-none tracking-tight ${
                  isActive ? 'font-bold' : 'font-medium'
                }`}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
