/**
 * YearBadges - Year filter badge component
 * Mirrors LanguageBadges pattern, reuses TypeBadgeItem for individual badges.
 * Mobile: horizontal scroll row, large tap targets.
 */

'use client';

import { memo } from 'react';
import { Card } from '@/components/ui/Card';
import { Icons } from '@/components/ui/Icon';
import { TypeBadgeItem } from './TypeBadgeItem';
import type { YearBadge } from '@/lib/types';

interface YearBadgesProps {
  badges: YearBadge[];
  selectedYears: Set<string>;
  onToggleYear: (year: string) => void;
  className?: string;
}

export const YearBadges = memo(function YearBadges({
  badges,
  selectedYears,
  onToggleYear,
  className = ''
}: YearBadgesProps) {
  if (badges.length === 0) {
    return null;
  }

  const handleClearAll = () => {
    selectedYears.forEach(year => onToggleYear(year));
  };

  const renderBadges = () => badges.map((badge) => (
    <TypeBadgeItem
      key={badge.year}
      type={badge.year}
      count={badge.count}
      isSelected={selectedYears.has(badge.year)}
      onToggle={() => onToggleYear(badge.year)}
    />
  ));

  return (
    <Card
      hover={false}
      className={`p-4 animate-fade-in bg-[var(--bg-color)]/50 backdrop-blur-none saturate-100 shadow-sm border-[var(--glass-border)] ${className}`}
    >
      <div className="flex items-start gap-3">
        <div className="flex items-center gap-2 shrink-0 pt-1">
          <Icons.Calendar size={16} className="text-[var(--accent-color)]" />
          <span className="text-sm font-semibold text-[var(--text-color)]">
            年份 ({badges.length}):
          </span>
        </div>

        <div className="hidden md:flex md:flex-1 min-w-0 -mx-1 px-1">
          <div className="flex items-center gap-2 flex-wrap p-1">
            {renderBadges()}
          </div>
        </div>

        <div className="flex md:hidden flex-1 min-w-0 -mx-1 px-1 overflow-hidden">
          <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-hide snap-x snap-mandatory">
            {renderBadges()}
          </div>
        </div>
      </div>

      {selectedYears.size > 0 && (
        <div className="mt-3 pt-3 border-t border-[var(--glass-border)]">
          <button
            onClick={handleClearAll}
            className="text-xs text-[var(--text-color-secondary)] hover:text-[var(--accent-color)]
                     flex items-center gap-1 transition-colors"
          >
            <Icons.X size={12} />
            清除筛选 ({selectedYears.size})
          </button>
        </div>
      )}
    </Card>
  );
});
