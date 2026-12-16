import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, MapPin, X } from 'lucide-react';
import { useGeocoding } from '../hooks/useGeocoding';
import type { GeocodeSuggestion, LocationPoint } from '../types/route';

interface AddressAutocompleteProps {
  id: string;
  label: string;
  placeholder: string;
  value: LocationPoint | null;
  queryText: string;
  onQueryChange: (text: string) => void;
  onSelect: (point: LocationPoint | null) => void;
  disabled?: boolean;
  accentColor?: 'emerald' | 'rose';
}

export function AddressAutocomplete({
  id,
  label,
  placeholder,
  value,
  queryText,
  onQueryChange,
  onSelect,
  disabled = false,
  accentColor = 'emerald',
}: AddressAutocompleteProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);

  const shouldSearch = isOpen && (!value || queryText !== value.label);
  const { results, isLoading, error } = useGeocoding(queryText, shouldSearch);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    setActiveIndex(-1);
  }, [results]);

  function handleSelectSuggestion(item: GeocodeSuggestion) {
    const point: LocationPoint = {
      latitude: item.latitude,
      longitude: item.longitude,
      label: item.short_label || item.label,
    };
    onSelect(point);
    onQueryChange(point.label);
    setIsOpen(false);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!isOpen || results.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? results.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0) {
      e.preventDefault();
      handleSelectSuggestion(results[activeIndex]);
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  }

  const dotClass =
    accentColor === 'emerald' ? 'bg-emerald-600' : 'bg-rose-600';

  return (
    <div ref={containerRef} className="relative">
      <label
        htmlFor={id}
        className="block text-[11px] font-medium text-slate-700 mb-1"
      >
        {label}
      </label>

      <div className="relative flex items-center">
        <span
          className={`absolute left-2.5 h-2 w-2 rounded-full ${dotClass} ring-2 ring-white`}
        />
        <input
          id={id}
          type="text"
          value={queryText}
          disabled={disabled}
          autoComplete="off"
          placeholder={placeholder}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            const nextText = e.target.value;
            onQueryChange(nextText);
            if (value && nextText !== value.label) {
              onSelect(null);
            }
            setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className="w-full rounded-lg border border-slate-300 bg-white pl-7 pr-7 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:bg-slate-100 disabled:text-slate-500 transition-colors"
        />

        <div className="absolute right-2 flex items-center gap-1">
          {isLoading ? (
            <Loader2 className="h-3.5 w-3.5 text-blue-600 animate-spin" />
          ) : value ? (
            <button
              type="button"
              aria-label={`Clear ${label}`}
              onClick={() => {
                onSelect(null);
                onQueryChange('');
                setIsOpen(false);
              }}
              className="p-0.5 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          ) : null}
        </div>
      </div>

      {value && (
        <div className="mt-1 flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
          <Check className="h-3 w-3 shrink-0" />
          <span>
            Pinned ({value.latitude.toFixed(4)}, {value.longitude.toFixed(4)})
          </span>
        </div>
      )}

      {isOpen && shouldSearch && queryText.trim().length >= 2 && (
        <div className="absolute z-40 mt-1 w-full rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden max-h-60 overflow-y-auto">
          {error ? (
            <div className="px-3 py-2.5 text-xs text-red-600">{error}</div>
          ) : results.length === 0 && !isLoading ? (
            <div className="px-3 py-2.5 text-xs text-slate-500">
              No matching locations found. Try city & state (e.g., &quot;Chicago, IL&quot;).
            </div>
          ) : (
            <ul role="listbox">
              {results.map((item, idx) => (
                <li key={`${item.latitude}-${item.longitude}-${idx}`}>
                  <button
                    type="button"
                    onClick={() => handleSelectSuggestion(item)}
                    className={`w-full text-left px-3 py-2 flex items-start gap-2.5 text-xs transition-colors cursor-pointer ${
                      idx === activeIndex
                        ? 'bg-blue-50 text-blue-900'
                        : 'hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="font-medium truncate">{item.short_label}</div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {item.label}
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
