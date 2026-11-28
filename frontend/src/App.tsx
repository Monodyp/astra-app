import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.js';
import { AppShell } from './components/AppShell.js';
import { ProtectedRoute } from './components/ProtectedRoute.js';
import { LoadingState } from './components/portal/StatusViews.js';
import { CheckInBoundary } from './features/checkin/CheckInBoundary.js';
import { Login } from './pages/Login.js';
import { Home } from './pages/Home.js';
import { Overview } from './pages/Overview.js';
import { DigitalID } from './pages/DigitalID.js';
import { Points } from './pages/Points.js';
import { OfficerGrantPoints } from './pages/OfficerGrantPoints.js';
import { OfficerMarketplace } from './pages/OfficerMarketplace.js';
import { Marketplace } from './pages/Marketplace.js';
import { VoucherDetails } from './pages/VoucherDetails.js';
import { Vouchers } from './pages/Vouchers.js';
import { EventDetail } from './pages/EventDetail.js';
import { PartnerInstructions } from './pages/PartnerInstructions.js';
import { AstrascendLayout } from './features/astrascend/components/AstrascendLayout.js';
import { LandingPage } from './features/astrascend/pages/LandingPage.js';
import {
  RequestPage,
  SuccessPage,
  LegacyServiceRedirect,
} from './features/astrascend/pages/RequestPage.js';
import { OfficerRequestsPage } from './features/astrascend/pages/OfficerRequestsPage.js';
import { Opportunities } from './pages/Opportunities.js';
// DevTools is only imported here; the route is registered only in DEV mode.
// Vite strips the branch in production builds via import.meta.env.DEV dead-code elimination.
import { DevTools } from './pages/DevTools.js';

const CheckIn = React.lazy(() =>
  import('./pages/CheckIn.js').then((page) => ({ default: page.CheckIn }))
);

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/events/:id" element={<EventDetail />} />
          <Route path="/astrascend" element={<AstrascendLayout />}>
            <Route index element={<LandingPage />} />
            <Route path="request" element={<RequestPage />} />
            <Route path="request/success" element={<SuccessPage />} />
            <Route
              path="service/:serviceId"
              element={<LegacyServiceRedirect />}
            />
            <Route
              path="officer"
              element={
                <ProtectedRoute role="officer">
                  <OfficerRequestsPage />
                </ProtectedRoute>
              }
            />
          </Route>
          {/* Dev-only test page — not registered in production */}
          {import.meta.env.DEV && (
            <Route path="/dev/test" element={<DevTools />} />
          )}
          <Route element={<AppShell />}>
            <Route
              path="/home"
              element={
                <ProtectedRoute>
                  <Overview />
                </ProtectedRoute>
              }
            />
            <Route
              path="/member"
              element={
                <ProtectedRoute>
                  <Navigate to="/home" replace />
                </ProtectedRoute>
              }
            />
            <Route
              path="/id"
              element={
                <ProtectedRoute>
                  <DigitalID />
                </ProtectedRoute>
              }
            />
            <Route
              path="/not-valid"
              element={
                <ProtectedRoute>
                  <Navigate to="/id" replace />
                </ProtectedRoute>
              }
            />
            <Route
              path="/points"
              element={
                <ProtectedRoute>
                  <Points />
                </ProtectedRoute>
              }
            />
            <Route
              path="/officer/grant-points"
              element={
                <ProtectedRoute role="officer">
                  <OfficerGrantPoints />
                </ProtectedRoute>
              }
            />
            <Route
              path="/officer/marketplace"
              element={
                <ProtectedRoute role="officer">
                  <OfficerMarketplace />
                </ProtectedRoute>
              }
            />
            <Route
              path="/checkin"
              element={
                <ProtectedRoute role="officer">
                  <CheckInBoundary>
                    <React.Suspense fallback={<LoadingState label="Opening the check-in station" />}>
                      <CheckIn />
                    </React.Suspense>
                  </CheckInBoundary>
                </ProtectedRoute>
              }
            />
            <Route
              path="/marketplace"
              element={
                <ProtectedRoute>
                  <Marketplace />
                </ProtectedRoute>
              }
            />
            <Route
              path="/vouchers"
              element={
                <ProtectedRoute>
                  <Vouchers />
                </ProtectedRoute>
              }
            />
            <Route
              path="/vouchers/:id"
              element={
                <ProtectedRoute>
                  <VoucherDetails />
                </ProtectedRoute>
              }
            />
            <Route
              path="/partner-instructions"
              element={<PartnerInstructions />}
            />
            <Route
              path="/opportunities"
              element={
                <ProtectedRoute>
                  <Opportunities />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
          <Route path="/" element={<Home />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
};
