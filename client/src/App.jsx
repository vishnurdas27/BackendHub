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
import './styles/globals.css';
import './styles/content.css';

// Pages of the original site that are still being rebuilt in React. Each
// route already exists so links from the notes land somewhere sensible.
const COMING_SOON = [
  ['review', 'Flashcard review'],
  ['dashboard', 'Dashboard'],
  ['interview', 'Interview prep'],
  ['glossary', 'Glossary'],
  ['projects', 'Practice projects'],
  ['code', 'Code examples'],
  ['labs', 'Hands-on labs'],
  ['tests/:id', 'Section test'],
  ['lab', 'API Lab'],
  ['lab/:id', 'API Lab exercise'],
];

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
                  <Route path="topics/:slug" element={<Topic />} />
                  <Route path="lessons" element={<Lessons />} />
                  <Route path="lessons/:name" element={<Lesson />} />
                  <Route path="login" element={<LoginPage />} />
                  {COMING_SOON.map(([path, title]) => (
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
