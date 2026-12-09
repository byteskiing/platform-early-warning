import { Link } from 'react-router-dom';
import emersonLogo from '../../assets/emerson-logo.png';

export function EarlyWarningBrand() {
  return (
    <Link className="ew-brand" to="/early-warning" aria-label="返回驾驶舱列表">
      <span className="ew-brand-mark"><img src={emersonLogo} alt="" /></span>
      <span>工艺过程智能预警系统</span>
    </Link>
  );
}
