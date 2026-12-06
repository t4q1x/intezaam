import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth, homeFor } from '@/lib/auth'
import { supabaseConfigured } from '@/lib/supabase'
import type { Role } from '@/lib/types'
import { PageLoader } from '@/components/ui/misc'
import { DashboardLayout } from '@/components/layout/DashboardLayout'
import Landing from '@/pages/Landing'
import { Login, Register, ForgotPassword, ResetPassword } from '@/pages/auth/AuthPages'
import { t } from '@/lib/i18n'

const CustomerHome = lazy(() => import('@/pages/customer/CustomerHome'))
const Explore = lazy(() => import('@/pages/customer/Explore'))
const Builder = lazy(() => import('@/pages/customer/Builder'))
const Assistant = lazy(() => import('@/pages/customer/Assistant'))
const Orders = lazy(() => import('@/pages/customer/Orders'))
const OrderDetail = lazy(() => import('@/pages/customer/OrderDetail'))
const AdminHome = lazy(() => import('@/pages/admin/AdminHome'))
const AdminRequests = lazy(() => import('@/pages/admin/Requests'))
const AdminRequestDetail = lazy(() => import('@/pages/admin/RequestDetail'))
const AdminVendors = lazy(() => import('@/pages/admin/Vendors'))
const AdminCustomers = lazy(() => import('@/pages/admin/Customers'))
const AdminCatalog = lazy(() => import('@/pages/admin/Catalog'))
const AdminFinance = lazy(() => import('@/pages/admin/Finance'))
const VendorHome = lazy(() => import('@/pages/vendor/VendorHome'))
const VendorRequests = lazy(() => import('@/pages/vendor/VendorRequests'))
const VendorRequestDetail = lazy(() => import('@/pages/vendor/VendorRequestDetail'))
const VendorEarnings = lazy(() => import('@/pages/vendor/VendorEarnings'))
const VendorProfile = lazy(() => import('@/pages/vendor/VendorProfile'))
const Messages = lazy(() => import('@/pages/shared/Messages'))
const ProfilePage = lazy(() => import('@/pages/shared/Profile'))

function RequireAuth({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { loading, session, roles: mine, primaryRole, vendor } = useAuth()
  const location = useLocation()
  if (loading) return <PageLoader />
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  if (roles && !roles.some((r) => mine.includes(r))) return <Navigate to={homeFor(primaryRole)} replace />
  // vendors without approval only see their pending page and account screens
  if (roles?.length === 1 && roles[0] === 'vendor' && vendor?.status !== 'approved' && !location.pathname.startsWith('/vendor/profile') && location.pathname !== '/vendor') {
    return <Navigate to="/vendor" replace />
  }
  return <>{children}</>
}

function GuestOnly({ children }: { children: ReactNode }) {
  const { loading, session, primaryRole } = useAuth()
  if (loading) return <PageLoader />
  if (session && primaryRole) return <Navigate to={homeFor(primaryRole)} replace />
  return <>{children}</>
}

/** Sends a signed-in user to the dashboard for their highest role once roles have loaded. */
function HomeRedirect() {
  const { loading, session, primaryRole } = useAuth()
  if (loading || (session && !primaryRole)) return <PageLoader />
  return <Navigate to={session ? homeFor(primaryRole) : '/login'} replace />
}

export default function App() {
  if (!supabaseConfigured) {
    return <div className="p-10 text-center text-sm">{t('Missing VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY environment variables.')}</div>
  }
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
        <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />

        <Route element={<RequireAuth roles={['customer']}><DashboardLayout /></RequireAuth>}>
          <Route path="/app" element={<CustomerHome />} />
          <Route path="/app/explore" element={<Explore />} />
          <Route path="/app/plan" element={<Builder />} />
          <Route path="/app/assistant" element={<Assistant />} />
          <Route path="/app/orders" element={<Orders />} />
          <Route path="/app/orders/:id" element={<OrderDetail />} />
        </Route>

        <Route element={<RequireAuth roles={['admin']}><DashboardLayout /></RequireAuth>}>
          <Route path="/admin" element={<AdminHome />} />
          <Route path="/admin/requests" element={<AdminRequests />} />
          <Route path="/admin/requests/:id" element={<AdminRequestDetail />} />
          <Route path="/admin/vendors" element={<AdminVendors />} />
          <Route path="/admin/customers" element={<AdminCustomers />} />
          <Route path="/admin/catalog" element={<AdminCatalog />} />
          <Route path="/admin/finance" element={<AdminFinance />} />
        </Route>

        <Route element={<RequireAuth roles={['vendor']}><DashboardLayout /></RequireAuth>}>
          <Route path="/vendor" element={<VendorHome />} />
          <Route path="/vendor/requests" element={<VendorRequests />} />
          <Route path="/vendor/requests/:id" element={<VendorRequestDetail />} />
          <Route path="/vendor/earnings" element={<VendorEarnings />} />
          <Route path="/vendor/profile" element={<VendorProfile />} />
        </Route>

        <Route element={<RequireAuth><DashboardLayout /></RequireAuth>}>
          <Route path="/messages" element={<Messages />} />
          <Route path="/profile" element={<ProfilePage />} />
        </Route>

        <Route path="/dashboard" element={<HomeRedirect />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}
