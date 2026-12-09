import { useNavigate } from 'react-router';
import { useAppDispatch } from '@/app/hooks';
import { loggedOut } from '../model/authSlice';

export function useSignOut(destination: '/' | '/login' = '/') {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  return () => {
    dispatch(loggedOut('manual'));
    void navigate(destination, { replace: true });
  };
}
