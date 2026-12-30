import { serve } from '../_shared/http.ts';
import { handleLobby } from '../_shared/lobby.ts';

serve(handleLobby);
