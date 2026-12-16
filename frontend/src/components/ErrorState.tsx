import { AlertCircle } from 'lucide-react';

interface ErrorStateProps {
  message: string;
  onDismiss?: () => void;
}

export function ErrorState({ message, onDismiss }: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 flex items-start gap-2.5"
    >
      <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
      <div className="flex-1 leading-relaxed">{message}</div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-red-600 hover:text-red-900 font-medium cursor-pointer"
        >
          Dismiss
        </button>
      )}
    </div>
  );
}
