import { resolveApiUrl } from './config';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { hostUri: '192.168.29.141:8081' } },
}));

describe('resolveApiUrl', () => {
  it('prefers explicit EXPO_PUBLIC_API_URL and strips trailing slashes', () => {
    expect(resolveApiUrl('https://api.example.com/api/v1///', '192.168.29.141:8081')).toBe(
      'https://api.example.com/api/v1',
    );
  });

  it('auto-detects LAN IP from Expo hostUri when envUrl is unset or blank', () => {
    expect(resolveApiUrl(undefined, '192.168.29.141:8081')).toBe(
      'http://192.168.29.141:3000/api/v1',
    );
    expect(resolveApiUrl('   ', 'exp://10.0.0.5:8081')).toBe('http://10.0.0.5:3000/api/v1');
  });

  it('handles IPv6 hostUri and falls back to localhost when neither is available', () => {
    expect(resolveApiUrl(undefined, '[::1]:8081')).toBe('http://[::1]:3000/api/v1');
    expect(resolveApiUrl(undefined, undefined)).toBe('http://localhost:3000/api/v1');
  });
});
