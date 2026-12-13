// src/App.tsx
import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useRestaurantSocket } from './hooks/useRestaurantSocket';
import { DemoHub } from './components/DemoHub';
import { CustomerView } from './components/CustomerView';
import { StaffAuthGate } from './components/StaffAuthGate';
import { StaffDashboard } from './components/StaffDashboard';
import { KitchenDisplay } from './components/KitchenDisplay';
import type { AppLang, StaffSessionInfo } from './shared/types';

type RouteView =
  | { kind: 'hub' }
  | { kind: 'table'; tableNumber: number }
  | { kind: 'staff' }
  | { kind: 'kitchen' };

function parseRoute(pathname: string): RouteView {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/staff') return { kind: 'staff' };
  if (clean === '/kitchen') return { kind: 'kitchen' };

  const tableMatch = /^\/table\/(\d+)$/.exec(clean);
  if (tableMatch) {
    const num = Number(tableMatch[1]);
    if (Number.isInteger(num) && num >= 1) {
      return { kind: 'table', tableNumber: num };
    }
  }

  return { kind: 'hub' };
}

export default function App() {
  const [route, setRoute] = useState<RouteView>(() => parseRoute(window.location.pathname));
  const [lang, setLang] = useState<AppLang>('en');
  // Staff session token kept strictly in React memory (never localStorage/sessionStorage)
  const [staffToken, setStaffToken] = useState<string | null>(null);
  const [staffSession, setStaffSession] = useState<StaffSessionInfo | null>(null);

  const {
    snapshot,
    isLoading,
    isConnected,
    error,
    placeOrder,
    callWaiter,
    updateOrderStatus,
    setOrderRush,
    transferTable,
    dismissAlert,
    toggleTableOpen,
    createTable,
    updateSpecialStock,
  } = useRestaurantSocket();

  const navigate = useCallback((path: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(parseRoute(path));
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseRoute(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleAuthenticated = useCallback((token: string, session: StaffSessionInfo) => {
    setStaffToken(token);
    setStaffSession(session);
  }, []);

  const handleLogout = useCallback(() => {
    if (staffToken) {
      void fetch('/api/staff/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${staffToken}` },
      });
    }
    setStaffToken(null);
    setStaffSession(null);
  }, [staffToken]);

  if (isLoading && snapshot.tables.length === 0) {
    return (
      <div className="min-h-screen bg-[#0B1120] text-[#F8FAFC] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-6 w-6 animate-spin text-[#D4AF37]" />
          <p className="text-sm text-[#94A3B8]">Connecting to TableTap...</p>
        </div>
      </div>
    );
  }

  if (error && snapshot.tables.length === 0) {
    return (
      <div className="min-h-screen bg-[#0B1120] text-[#F8FAFC] flex items-center justify-center p-6">
        <div className="max-w-md rounded-2xl bg-[#131C31] border border-white/10 p-6 text-center space-y-3">
          <h1 className="font-display text-2xl font-semibold">Connection Unavailable</h1>
          <p className="text-sm text-[#94A3B8]">{error}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="h-11 rounded-xl bg-[#D4AF37] px-5 text-xs font-semibold text-[#0B1120]"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  if (route.kind === 'table') {
    const table = snapshot.tables.find((t) => t.number === route.tableNumber);
    const tableOrders = snapshot.orders.filter((o) => o.tableNumber === route.tableNumber);
    const hasActiveAlert = snapshot.alerts.some(
      (a) => a.tableNumber === route.tableNumber && a.dismissedAt === null,
    );

    return (
      <CustomerView
        tableNumber={route.tableNumber}
        table={table}
        menu={snapshot.menu}
        specialStock={snapshot.specialStock}
        tableOrders={tableOrders}
        hasActiveAlert={hasActiveAlert}
        lang={lang}
        onChangeLang={setLang}
        onBackToHub={() => navigate('/')}
        onPlaceOrder={placeOrder}
        onCallWaiter={callWaiter}
      />
    );
  }

  if (route.kind === 'staff') {
    if (!staffToken || !staffSession) {
      return (
        <StaffAuthGate
          portalName="Staff Dashboard"
          onAuthenticated={handleAuthenticated}
          onBackToHub={() => navigate('/')}
        />
      );
    }

    return (
      <StaffDashboard
        session={staffSession}
        staffToken={staffToken}
        tables={snapshot.tables}
        orders={snapshot.orders}
        alerts={snapshot.alerts}
        menu={snapshot.menu}
        specialStock={snapshot.specialStock}
        isConnected={isConnected}
        onNavigate={navigate}
        onLogout={handleLogout}
        onUpdateOrderStatus={updateOrderStatus}
        onSetOrderRush={setOrderRush}
        onTransferTable={transferTable}
        onDismissAlert={dismissAlert}
        onToggleTableOpen={toggleTableOpen}
        onCreateTable={createTable}
        onUpdateSpecialStock={updateSpecialStock}
      />
    );
  }

  if (route.kind === 'kitchen') {
    if (!staffToken || !staffSession) {
      return (
        <StaffAuthGate
          portalName="Kitchen Display"
          onAuthenticated={handleAuthenticated}
          onBackToHub={() => navigate('/')}
        />
      );
    }

    return (
      <KitchenDisplay
        session={staffSession}
        staffToken={staffToken}
        orders={snapshot.orders}
        isConnected={isConnected}
        onNavigate={navigate}
        onLogout={handleLogout}
        onUpdateOrderStatus={updateOrderStatus}
      />
    );
  }

  const activeOrderCount = snapshot.orders.filter((o) => o.status !== 'served').length;
  const activeAlertCount = snapshot.alerts.length;

  return (
    <DemoHub
      tables={snapshot.tables}
      activeOrderCount={activeOrderCount}
      activeAlertCount={activeAlertCount}
      lang={lang}
      onChangeLang={setLang}
      onNavigate={navigate}
    />
  );
}
