import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ContentProvider } from './context/ContentContext';
import { ProgressProvider } from './context/ProgressContext';
import { ToastProvider } from './context/ToastContext';
import AppLayout from './components/AppLayout/AppLayout';
import Home from './pages/Home/Home';
import Topic from './pages/Topic/Topic';
import LoginPage from './pages/LoginPage/LoginPage';
import AuthCallback from './pages/AuthCallback/AuthCallback';
import NotFound from './pages/NotFound/NotFound';
import Lesson from './pages/Lesson/Lesson';
import Lessons from './pages/Lessons/Lessons';
import Topics from './pages/Topics/Topics';
import RoadmapPage from './pages/Roadmap/RoadmapPage';
import Review from './pages/Review/Review';
import Dashboard from './pages/Dashboard/Dashboard';
import Admin from './pages/Admin/Admin';
import Practice from './pages/Practice/Practice';
import Interview from './pages/Interview/Interview';
import Tests from './pages/Tests/Tests';
import Test from './pages/Tests/Test';
import Projects from './pages/Projects/Projects';
import Glossary from './pages/Glossary/Glossary';
import Library from './pages/Library/Library';
import LabHome from './pages/Lab/LabHome';
import LabRoute from './pages/Lab/LabRoute';
import ImportPage from './pages/Import/Import';
import Privacy from './pages/Legal/Privacy';
import Terms from './pages/Legal/Terms';
import './styles/globals.css';
import './styles/content.css';

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <ContentProvider>
          <ProgressProvider>
            <BrowserRouter>
              <Routes>
                <Route path="/auth/callback" element={<AuthCallback />} />
                <Route path="/" element={<AppLayout />}>
                  <Route index element={<Home />} />
                  <Route path="topics" element={<Topics />} />
                  <Route path="topics/:slug" element={<Topic />} />
                  <Route path="roadmap" element={<RoadmapPage />} />
                  <Route path="review" element={<Review />} />
                  <Route path="dashboard" element={<Dashboard />} />
                  <Route path="admin" element={<Admin />} />
                  <Route path="practice" element={<Practice />} />
                  <Route path="interview" element={<Interview />} />
                  <Route path="tests" element={<Tests />} />
                  <Route path="tests/:id" element={<Test />} />
                  <Route path="projects" element={<Projects />} />
                  <Route path="glossary" element={<Glossary />} />
                  <Route path="code" element={<Library key="code" name="code" />} />
                  <Route path="labs" element={<Library key="labs" name="labs" />} />
                  <Route path="lab" element={<LabHome />} />
                  <Route path="lab/sandbox" element={<LabRoute sandbox />} />
                  <Route path="lab/:id" element={<LabRoute />} />
                  <Route path="import" element={<ImportPage />} />
                  <Route path="lessons" element={<Lessons />} />
                  <Route path="lessons/:name" element={<Lesson />} />
                  <Route path="login" element={<LoginPage />} />
                  <Route path="privacy" element={<Privacy />} />
                  <Route path="terms" element={<Terms />} />
                  <Route path="*" element={<NotFound />} />
                </Route>
              </Routes>
            </BrowserRouter>
          </ProgressProvider>
        </ContentProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
