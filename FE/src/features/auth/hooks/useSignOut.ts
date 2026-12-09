import { useNavigate } from 'react-router';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { useLogoutMutation } from '../api/authApi';
import { loggedOut } from '../model/authSlice';

export function useSignOut(destination: '/' | '/login' = '/') {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const accessToken = useAppSelector((state) => state.auth.accessToken);
  const [requestLogout] = useLogoutMutation();

  return () => {
    if (accessToken) {
      void requestLogout(accessToken)
        .unwrap()
        .catch(() => undefined);
    }
    dispatch(loggedOut('manual'));
    void navigate(destination, { replace: true });
  };
}
