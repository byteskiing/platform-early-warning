import { shellScreenListUrl } from '../workspace/screenNavigation';
import emersonLogo from '../../assets/emerson-logo.png';

/**
 * The cockpit runs in the standalone document, which has no screen-list route:
 * the card page lives in the shell document at the module root. A router Link
 * would stay inside this document and land on the index redirect back to the
 * cockpit, so the brand leaves via a real anchor, carrying the shell list
 * search parameters exactly like the topbar back button.
 */
export function EarlyWarningBrand() {
  const list = new URLSearchParams(new URLSearchParams(window.location.search).get('list') ?? '');
  return (
    <a className="ew-brand" href={shellScreenListUrl(list)} aria-label="返回驾驶舱列表">
      <span className="ew-brand-mark"><img src={emersonLogo} alt="" /></span>
      <span>工艺过程智能预警系统</span>
    </a>
  );
}
