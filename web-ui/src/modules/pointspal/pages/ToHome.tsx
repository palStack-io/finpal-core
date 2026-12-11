import { Navigate } from 'react-router-dom';

/** The old pointsPal tabs (Best card, Caps, Redeem) folded into the home on 2026-11-22: their addresses land there. */
const ToHome = () => <Navigate to="/pointspal" replace />;

export default ToHome;
