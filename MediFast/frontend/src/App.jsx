import React, { Suspense, lazy } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import CartSwitchDialog from "./components/CartSwitchDialog";
import ProtectedRoute from "./components/ProtectedRoute";
import Home from "./pages/Home";
import Search from "./pages/Search";
import MedicineDetails from "./pages/MedicineDetails";
import Cart from "./pages/Cart";
import Checkout from "./pages/Checkout";
import Orders from "./pages/Orders";
import Pharmacies from "./pages/Pharmacies";
import Prescription from "./pages/Prescription";
import Profile from "./pages/Profile";
import Login from "./pages/Login";
import Register from "./pages/Register";
import { Skeleton } from "./components/Skeleton";

// Loaded on demand: students never download the staff dashboards, and the map library loads only on pages with a map.
const MapPage = lazy(() => import("./pages/MapPage"));
const OrderDetails = lazy(() => import("./pages/OrderDetails"));
const PharmacyDashboard = lazy(() => import("./pages/PharmacyDashboard"));
const DeliveryDashboard = lazy(() => import("./pages/DeliveryDashboard"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const PageLoading = () => <div className="container page"><Skeleton h={320} r={16} /></div>;

function ScrollToTop() {
  const { pathname } = useLocation();
  React.useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Navbar />
      <main className="app-main">
        <Suspense fallback={<PageLoading />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/search" element={<Search />} />
          <Route path="/medicine/:id" element={<MedicineDetails />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/checkout" element={<ProtectedRoute roles={["STUDENT"]}><Checkout /></ProtectedRoute>} />
          <Route path="/orders" element={<ProtectedRoute roles={["STUDENT"]}><Orders /></ProtectedRoute>} />
          <Route path="/orders/:id" element={<ProtectedRoute roles={["STUDENT"]}><OrderDetails /></ProtectedRoute>} />
          <Route path="/pharmacies" element={<Pharmacies />} />
          <Route path="/map" element={<MapPage />} />
          <Route path="/prescription" element={<ProtectedRoute roles={["STUDENT"]}><Prescription /></ProtectedRoute>} />
          <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/pharmacy" element={<ProtectedRoute roles={["PHARMACY", "ADMIN"]}><PharmacyDashboard /></ProtectedRoute>} />
          <Route path="/delivery" element={<ProtectedRoute roles={["DELIVERY", "ADMIN"]}><DeliveryDashboard /></ProtectedRoute>} />
          <Route path="/admin" element={<ProtectedRoute roles={["ADMIN"]}><AdminDashboard /></ProtectedRoute>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </main>
      <Footer />
      <CartSwitchDialog />
    </>
  );
}
