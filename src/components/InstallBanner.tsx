import { Download, Share, X } from 'lucide-react';

interface InstallBannerProps {
  canPromptInstall: boolean;
  showIosHint: boolean;
  onInstall: () => void;
  onDismiss: () => void;
}

export function InstallBanner({
  canPromptInstall,
  showIosHint,
  onInstall,
  onDismiss,
}: InstallBannerProps) {
  if (!canPromptInstall && !showIosHint) return null;

  return (
    <div className="banner info" role="region" aria-label="Install Zara">
      {canPromptInstall ? (
        <>
          <Download size={16} aria-hidden="true" />
          <span>
            <strong>Install Zara</strong> on this device for quick launch from your home screen or dock and offline access to the interface.
          </span>
          <div className="banner-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={onInstall}>
              Install Zara
            </button>
            <button type="button" className="btn btn-sm" onClick={onDismiss} aria-label="Dismiss install banner">
              <X size={14} />
            </button>
          </div>
        </>
      ) : (
        <>
          <Share size={16} aria-hidden="true" />
          <span>
            To install Zara on iPhone or iPad, tap <strong>Share</strong> in Safari and choose <strong>Add to Home Screen</strong>.
          </span>
          <div className="banner-actions">
            <button type="button" className="btn btn-sm" onClick={onDismiss} aria-label="Dismiss install hint">
              <X size={14} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
