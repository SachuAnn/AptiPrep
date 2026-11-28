import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AppProvider, useApp } from './context';
import Layout from './components/Layout';
import { Empty, Loading } from './components/UI';
import Dashboard from './pages/Dashboard';
import Auth from './pages/Auth';
import { Study, Topic } from './pages/Study';
import Practice from './pages/Practice';
import Test from './pages/Test';
import Result from './pages/Result';
import Bookmarks from './pages/Bookmarks';
import Leaderboard from './pages/Leaderboard';
import Admin from './pages/Admin';
import { AdminTestsList, AdminTestBuilder, AdminTestAssign, AdminTestMonitor } from './pages/AdminTests';
import { MyTestsList, TestInstructions, ProctoredTestRunner, AssignedTestResult } from './pages/MyTests';
import { AdminDashboard, AdminMarks, AdminRankings } from './pages/AdminWorkspace';
import AdminStudents from './pages/AdminStudents';
import AdminFeedback from './pages/AdminFeedback';
import { Materials } from './pages/Materials';
import '@fontsource-variable/geist';
import './styles.css';
import './admin.css';
import './workspace-theme.css';

function Protected({ admin = false }) {
  const { user, loading } = useApp(), location = useLocation();
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (admin && user.role !== 'admin') return <Empty title="This space is for administrators">Head back to your practice workspace.</Empty>;
  return <Outlet />;
}
function Home() {
  const { user, loading } = useApp();
  if (loading) return <Loading />;
  return user?.role === 'admin' ? <AdminDashboard /> : <Dashboard />;
}
class ErrorBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <div className="empty"><h1>Let’s try that again.</h1><p>The page ran into an unexpected problem.</p><button className="button mt-4" onClick={() => window.location.assign('/')}>Back to overview</button></div> : this.props.children; }
}
ReactDOM.createRoot(document.getElementById('root')).render(<React.StrictMode><ErrorBoundary><BrowserRouter><AppProvider><Routes>
  <Route element={<Layout />}>
    <Route index element={<Home />} /><Route path="login" element={<Auth />} />
    <Route path="signup" element={<Navigate to="/login?mode=register" replace />} />
    <Route path="reset-password" element={<Auth reset />} />
    <Route path="study" element={<Study />} /><Route path="study/:id" element={<Topic />} />
    <Route element={<Protected />}>
      <Route path="practice" element={<Practice />} />
      <Route path="test" element={<Test />} />
      <Route path="results/:id" element={<Result />} />
      <Route path="bookmarks" element={<Bookmarks />} />
      <Route path="leaderboard" element={<Leaderboard />} />
      <Route path="my-tests" element={<MyTestsList />} />
      <Route path="resources" element={<Materials />} />
      <Route path="my-tests/:id" element={<TestInstructions />} />
      <Route path="proctored-test/:attemptId" element={<ProctoredTestRunner />} />
      <Route path="assigned-results/:id" element={<AssignedTestResult />} />
    </Route>
    <Route element={<Protected admin />}>
      <Route path="admin" element={<Admin />} />
      <Route path="admin/students" element={<AdminStudents />} />
      <Route path="admin/feedback" element={<AdminFeedback />} />
      <Route path="admin/materials/question-guides" element={<Materials manage />} />
      <Route path="admin/materials/syllabus" element={<Materials manage initial="syllabus" />} />
      <Route path="admin/marks" element={<AdminMarks />} />
      <Route path="admin/leaderboard" element={<AdminRankings />} />
      <Route path="admin/tests" element={<AdminTestsList />} />
      <Route path="admin/tests/new" element={<AdminTestBuilder />} />
      <Route path="admin/tests/:id/edit" element={<AdminTestBuilder />} />
      <Route path="admin/tests/:id/assign" element={<AdminTestAssign />} />
      <Route path="admin/tests/:id/monitor" element={<AdminTestMonitor />} />
    </Route>
    <Route path="*" element={<Empty title="A little off the path."><a className="text-button" href="/">Back to your overview →</a></Empty>} />
  </Route>
</Routes></AppProvider></BrowserRouter></ErrorBoundary></React.StrictMode>);
