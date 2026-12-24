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
import ComingSoon from './pages/ComingSoon/ComingSoon';
import NotFound from './pages/NotFound/NotFound';
import Lesson from './pages/Lesson/Lesson';
import Lessons from './pages/Lessons/Lessons';
import Topics from './pages/Topics/Topics';
import RoadmapPage from './pages/Roadmap/RoadmapPage';
import Review from './pages/Review/Review';
import { COMING_SOON } from './utils/routes';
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
                  <Route path="lessons" element={<Lessons />} />
                  <Route path="lessons/:name" element={<Lesson />} />
                  <Route path="login" element={<LoginPage />} />
                  {/* Not rebuilt yet: links inside the notes still land somewhere sensible. */}
                  {COMING_SOON.map(({ path, title }) => (
                    <Route key={path} path={path} element={<ComingSoon title={title} />} />
                  ))}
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
