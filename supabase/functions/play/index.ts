import { serve } from '../_shared/http.ts';
import { handlePlay } from '../_shared/play.ts';
import type { PlayRequest } from '../_shared/play.ts';

serve<PlayRequest>((body, who) => handlePlay(body, who));
