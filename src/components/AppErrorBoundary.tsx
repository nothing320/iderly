import React from "react";
import { STORAGE_KEYS } from "../config/dexConfig";

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  AppErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
    const message =
      error instanceof Error ? error.message : "An unexpected error occurred.";
    return { hasError: true, errorMessage: message };
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleResetAndReload = () => {
    try {
      localStorage.removeItem(STORAGE_KEYS.brokerId);
      localStorage.removeItem(STORAGE_KEYS.brokerName);
      localStorage.removeItem(STORAGE_KEYS.networkId);
      localStorage.removeItem(STORAGE_KEYS.tvScriptSrc);
    } catch {
      // ignore storage errors
    }
    window.location.hash = "/trading";
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-[#F4F6FA] dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="space-y-1">
              <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Unable to initialize Impulse Armor
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {this.state.errorMessage}
              </p>
            </div>
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={this.handleReload}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-[#0B429C] dark:bg-blue-600 text-white hover:bg-[#083278] dark:hover:bg-blue-500 transition-colors"
              >
                Reload App
              </button>
              <button
                type="button"
                onClick={this.handleResetAndReload}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#192130] transition-colors"
              >
                Reset to Demo &amp; Reload
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
