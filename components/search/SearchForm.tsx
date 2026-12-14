'use client';

import { SearchLoadingAnimation } from '@/components/SearchLoadingAnimation';
import { SearchBox } from './SearchBox';

interface SearchFormProps {
  onSearch: (query: string) => void;
  onClear?: () => void;
  onCancel?: () => void;
  isLoading: boolean;
  initialQuery?: string;
  currentSource?: string;
  checkedSources?: number;
  totalSources?: number;
  placeholder?: string;
  isPremium?: boolean;
}

export function SearchForm({
  onSearch,
  onClear,
  onCancel,
  isLoading,
  initialQuery = '',
  currentSource = '',
  checkedSources = 0,
  totalSources = 16,
  placeholder,
  isPremium = false,
}: SearchFormProps) {
  return (
    <div className="max-w-3xl mx-auto">
      <SearchBox
        onSearch={onSearch}
        onClear={onClear}
        initialQuery={initialQuery}
        placeholder={placeholder}
        isPremium={isPremium}
      />

      {/* Loading Animation */}
      {isLoading && (
        <div className="mt-4">
          <SearchLoadingAnimation
            currentSource={currentSource}
            checkedSources={checkedSources}
            totalSources={totalSources}
          />
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="mt-2 mx-auto block min-h-[44px] px-5 py-2 rounded-full text-sm font-semibold border border-[var(--glass-border)] bg-[var(--glass-bg)] text-[var(--text-color-secondary)] hover:text-[var(--text-color)] cursor-pointer"
            >
              停止搜尋
            </button>
          )}
        </div>
      )}
    </div>
  );
}
