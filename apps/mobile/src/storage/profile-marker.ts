import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AuthUser } from '../features/auth/auth.types';

// Native credentials and the active profile belong to one installed app.
export const profileMarkerStorage = AsyncStorage;
export const profileSessionScope = (_user: AuthUser): string | undefined => undefined;
