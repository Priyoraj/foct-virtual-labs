Functions of the Octave packages that are written in C++ or Fortran there, written again as Octave functions (or with the help of
octave-image.js). Each part goes into /lab/pkg/<package>/, which joins the path before the package.
%%%% signal/sosfilt.m
function y = sosfilt (sos, x)
  if (nargin != 2) print_usage (); endif
  if (columns (sos) != 6) error ("sosfilt: SOS must have six columns"); endif
  y = x;
  for k = 1:rows (sos)
    y = filter (sos(k,1:3), sos(k,4:6), y);
  endfor
end
%%%% signal/upfirdn.m
function y = upfirdn (x, h, p = 1, q = 1)
  if (nargin < 2) print_usage (); endif
  flat = isvector (x) && rows (x) == 1;
  if (flat) x = x(:); endif
  n = rows (x); h = h(:); len = ceil (((n - 1) * p + numel (h)) / q);
  u = zeros ((n - 1) * p + numel (h), columns (x));
  u(1:p:(n-1)*p+1,:) = x;
  y = filter (h, 1, u)(1:q:end,:)(1:len,:);
  if (flat) y = y.'; endif
end
%%%% signal/medfilt1.m
function y = medfilt1 (x, n = 3, varargin)
  if (nargin < 1) print_usage (); endif
  if (! ischar (n) && ! (isscalar (n) && n > 0 && n < Inf && n == fix (n))) error ("medfilt1: N must be a positive integer"); endif
  words = varargin(cellfun (@ischar, varargin)); rest = varargin(! cellfun (@ischar, varargin));
  if (ischar (n)) words{end+1} = n; n = 3; endif
  cut = any (strcmpi (words, "truncate")); skip = any (strcmpi (words, "omitnan"));
  dim = []; if (numel (rest) > 1) dim = rest{2}; elseif (numel (rest) == 1) dim = rest{1}; endif
  if (isempty (dim)) dim = find (size (x) != 1, 1); if (isempty (dim)) dim = 1; endif; endif
  way = [dim, 1:dim-1, dim+1:ndims(x)]; x = permute (x, way); sz = size (x); m = sz(1); x = reshape (x, m, []);
  before = floor (n / 2); at = (1:m)' + (-before:n-1-before); out = at < 1 | at > m; at(out) = 1;
  y = zeros (size (x));
  for c = 1:columns (x)
    w = reshape (x(at,c), m, n);
    if (cut) w(out) = NaN; else w(out) = 0; endif
    if (cut || skip)
      if (! skip) bad = any (isnan (w) & ! out, 2); else bad = false (m, 1); endif
      w = sort (w, 2); k = sum (! isnan (w), 2); k(k == 0) = 1;
      y(:,c) = (w(sub2ind (size (w), (1:m)', floor ((k+1)/2))) + w(sub2ind (size (w), (1:m)', floor (k/2) + 1))) / 2;
      y(bad,c) = NaN;
    else
      y(:,c) = median (w, 2);
    endif
  endfor
  y = ipermute (reshape (y, sz), way);
end
%%%% signal/remez.m
function h = remez (n, f, a, w = [], ftype = "bandpass", density = 16)
  if (nargin < 3) print_usage (); endif
  if (ischar (w)) density = ftype; ftype = w; w = []; if (ischar (density)) density = 16; endif; endif
  h = __remez__ (n, f, a, w, ftype, max (density, 32));
end
%%%% signal/firpm.m
function [h, err, res] = firpm (n, f, a, varargin)
  if (nargin < 3) print_usage (); endif
  if (! isnumeric (a)) error ("firpm: here A must be a vector of amplitudes"); endif
  w = []; ftype = "bandpass"; density = 16;
  for k = varargin
    if (ischar (k{1})) ftype = k{1}; elseif (iscell (k{1})) if (numel (k{1})) density = max (16, k{1}{1}); endif; else w = k{1}; endif
  endfor
  if (numel (a) == numel (f) / 2) a = [a(:)'; a(:)'](:); endif
  if (strncmpi (ftype, "a", 1)) ftype = "hilbert"; elseif (strncmpi (ftype, "s", 1)) ftype = "bandpass"; endif
  if (! isscalar (n) || n != fix (n) || n < 1) error ("firpm parameter N (filter order) must be an integer"); endif
  [h, err] = __remez__ (n, f, a, w, ftype, max (density, 32)); h = h.';
  res = struct ("fgrid", [], "des", [], "wt", []);
end
%%%% signal/__remez__.m
## The best FIR filter with a linear phase (Parks and McClellan: Remez's exchange on a grid of frequencies)
function [h, err] = __remez__ (n, f, a, w, ftype, density)
  f = f(:); a = a(:); nb = numel (f) / 2;
  if (nb != fix (nb) || numel (a) != numel (f)) error ("remez: F and A must have the same, even number of values"); endif
  if (any (f < 0 | f > 1) || any (diff (f) < 0)) error ("remez: frequencies must rise from 0 to 1 (1 is half the sampling frequency)"); endif
  if (isempty (w)) w = ones (nb, 1); elseif (numel (w) != nb) error ("remez: W must have one value for each band"); endif
  odd = strncmpi (ftype, "h", 1) || strncmpi (ftype, "d", 1); slope = strncmpi (ftype, "d", 1);
  if (! odd && mod (n, 2) && a(end) != 0 && f(end) == 1) n++; endif             # as the original: no odd order with a gain at 1
  if (odd) r = floor ((n + 1) / 2); else r = floor (n / 2) + 1; if (mod (n, 2)) r = (n + 1) / 2; endif; endif
  step = 1 / (density * r); F = D = W = E = [];                                 # the grid, what is wanted, weights, ends of bands
  for b = 1:nb
    lo = f(2*b-1); hi = f(2*b);
    if (odd && lo < step) lo = step; endif
    if ((xor (odd, mod (n, 2) == 1)) && hi > 1 - step) hi = 1 - step; endif     # types II and III are zero there
    x = linspace (lo, hi, max (2, round ((hi - lo) / step) + 1))';
    d = a(2*b-1) + (a(2*b) - a(2*b-1)) * (x - f(2*b-1)) / max (f(2*b) - f(2*b-1), eps);
    v = w(b) * ones (size (x)); if (slope && any (d > 0.0001)) v ./= x; endif
    F = [F; x]; D = [D; d]; W = [W; v]; e = false (size (x)); e([1 end]) = true; E = [E; e];
  endfor
  o = pi * F; half = mod (n, 2) == 1;
  if (! odd && ! half) Q = ones (size (o)); elseif (! odd) Q = cos (o/2); elseif (! half) Q = sin (o); else Q = sin (o/2); endif
  D ./= Q; W .*= Q; x = cos (o); g = numel (x); ext = round (linspace (1, g, r + 1))'; s = (-1) .^ (0:r)';
  for turn = 1:80
    xe = x(ext); d = xe - xe' + eye (r + 1); ad = 1 ./ prod (2 * d, 2);
    dl = sum (ad .* D(ext)) / sum (ad .* s ./ W(ext)); y = D(ext) - s * dl ./ W(ext);
    d = xe(1:r) - xe(1:r)' + eye (r); c = 1 ./ prod (2 * d, 2);
    t = x - xe(1:r)'; hit = abs (t) < 1e-14; t(hit) = 1; k = c' ./ t; A = (k * y(1:r)) ./ sum (k, 2);
    [i, j] = find (hit); A(i) = y(j);
    e = W .* (D - A);
    up = [true; e(2:end) >= e(1:end-1)] & [e(1:end-1) >= e(2:end); true]; down = [true; e(2:end) <= e(1:end-1)] & [e(1:end-1) <= e(2:end); true];
    cand = find ((up & e > 0) | (down & e < 0) | (E & abs (e) >= abs (dl) * (1 - 1e-9)));
    keep = [];                                                                  # signs must alternate: the larger of neighbours stays
    for q = cand'
      if (isempty (keep) || sign (e(q)) != sign (e(keep(end)))) keep(end+1) = q; elseif (abs (e(q)) > abs (e(keep(end)))) keep(end) = q; endif
    endfor
    while (numel (keep) > r + 1)
      if (numel (keep) == r + 2) if (abs (e(keep(1))) < abs (e(keep(end)))) keep(1) = []; else keep(end) = []; endif
      else [~, q] = min (abs (e(keep(1:end-1))) + abs (e(keep(2:end)))); if (q == 1) keep(1) = []; elseif (q == numel (keep) - 1) keep(end) = []; else keep([q q+1]) = []; endif; endif
    endwhile
    if (numel (keep) < r + 1) break; endif
    done = isequal (keep(:), ext(:)) || max (abs (e(keep))) - min (abs (e(keep))) < 1e-7 * max (abs (e(keep)));
    ext = keep(:);
    if (done) break; endif
  endfor
  err = abs (dl);
  p = (0.5:r)' / r; q = pi * p; t = cos (q) - xe(1:r)'; hit = abs (t) < 1e-14; t(hit) = 1; k = c' ./ t; A = (k * y(1:r)) ./ sum (k, 2); [i, j] = find (hit); A(i) = y(j);
  if (! odd && ! half) b = cos (q * (0:r-1)) \ A; h = [b(end:-1:2)/2; b(1); b(2:end)/2];
  elseif (! odd) b = cos (q * ((1:r) - 0.5)) \ (A .* cos (q/2)); h = [b(end:-1:1); b] / 2;
  elseif (! half) b = sin (q * (1:r)) \ (A .* sin (q)); h = [b(end:-1:1); 0; -b] / 2;
  else b = sin (q * ((1:r) - 0.5)) \ (A .* sin (q/2)); h = [b(end:-1:1); -b] / 2; endif
end
%%%% signal/__fwht__.m
function y = __fwht__ (x)
  n = rows (x); y = x; h = 1;
  while (h < n)
    y = reshape (y, h, 2, []);
    y = cat (2, y(:,1,:) + y(:,2,:), y(:,1,:) - y(:,2,:));
    y = reshape (y, 2*h, []);
    h *= 2;
  endwhile
  y = reshape (y, size (x));
end
%%%% control/is_matrix.m
function r = is_matrix (varargin)
  r = all (cellfun (@(a) ndims (a) == 2 && isnumeric (a), varargin));
end
%%%% control/is_real_matrix.m
function r = is_real_matrix (varargin)
  r = all (cellfun (@(a) ndims (a) == 2 && isnumeric (a) && isreal (a), varargin));
end
%%%% control/is_real_square_matrix.m
function r = is_real_square_matrix (varargin)
  r = all (cellfun (@(a) ndims (a) == 2 && isnumeric (a) && isreal (a) && rows (a) == columns (a), varargin));
end
%%%% control/is_real_vector.m
function r = is_real_vector (varargin)
  r = all (cellfun (@(a) ndims (a) == 2 && isnumeric (a) && isreal (a) && any (size (a) == 1), varargin));
end
%%%% control/is_real_scalar.m
function r = is_real_scalar (varargin)
  r = all (cellfun (@(a) isnumeric (a) && isreal (a) && isscalar (a), varargin));
end
%%%% control/is_vector.m
function r = is_vector (varargin)
  r = all (cellfun (@(a) ndims (a) == 2 && isnumeric (a) && any (size (a) == 1), varargin));
end
%%%% control/is_zp_vector.m
function r = is_zp_vector (varargin)
  r = all (cellfun (@(a) ndims (a) == 2 && isnumeric (a) && ! (rows (a) > 1 && columns (a) > 1), varargin));
end
%%%% control/__lti_input_idx__.m
function [m, o, f] = __lti_input_idx__ (args)
  n = numel (args); k = find (cellfun (@ischar, args), 1);
  if (isempty (k)) k = n; else k--; endif
  f = n > 0 && k > 0 && isobject (args{k}); 
  m = 1:k-f; o = k+1-f:n;
end
%%%% control/__sl_ab04md__.m
## z = alpha (beta + s) / (beta - s), or back
function [a, b, c, d] = __sl_ab04md__ (a, b, c, d, alpha, beta, back)
  n = rows (a); I = eye (n); k = sqrt (2 * alpha * beta);
  if (back)
    M = alpha * I + a; d -= c * (M \ b); c1 = k * (c / M); b = k * (M \ b); a = beta * (M \ (a - alpha * I)); c = c1;
  else
    M = beta * I - a; d += c * (M \ b); c1 = k * (c / M); b = k * (M \ b); a = alpha * (M \ (beta * I + a)); c = c1;
  endif
end
%%%% control/__sl_mb05nd__.m
function [ex, in] = __sl_mb05nd__ (a, t, tol)
  n = rows (a); M = expm ([a, eye(n); zeros(n, 2*n)] * t);
  ex = M(1:n,1:n); in = M(1:n,n+1:end);
end
%%%% control/__stairs__.m
## Orthogonal z: its first n columns span the states that the inputs reach
function [z, n] = __stairs__ (a, b, tol = 0)
  k = rows (a); Q = zeros (k, 0); V = b;
  if (! (tol > 0)) tol = 1e-13; endif
  tol *= k * max (norm ([a, b], "fro"), eps);
  while (columns (Q) < k && ! isempty (V))
    V -= Q * (Q' * V); V -= Q * (Q' * V);
    [U, S] = svd (V, "econ"); if (isvector (S)) S = S(1); else S = diag (S); endif
    r = sum (S > tol);
    if (r == 0) break; endif
    U = U(:,1:r); Q = [Q, U]; V = a * U;
  endwhile
  n = columns (Q); z = [Q, null(Q')];
  if (n == 0) z = eye (k); endif
end
%%%% control/__sl_tb01pd__.m
function [a, b, c] = __sl_tb01pd__ (a, b, c, tol, scaled)
  [z, n] = __stairs__ (a, b, tol); z = z(:,1:n); a = z' * a * z; b = z' * b; c = c * z;
  [z, n] = __stairs__ (a', c', tol); z = z(:,1:n); a = z' * a * z; b = z' * b; c = c * z;
end
%%%% control/__sl_tg01jd__.m
function [a, e, b, c] = __sl_tg01jd__ (a, e, b, c, varargin)
end
%%%% control/__sl_ab01od__.m
function [ac, bc, z, n] = __sl_ab01od__ (a, b, tol = 0)
  [z, n] = __stairs__ (a, b, tol); ac = z' * a * z; bc = z' * b;
end
%%%% control/__sl_tb01ud__.m
function [ac, bc, cc, z, n] = __sl_tb01ud__ (a, b, c, tol = 0)
  [z, n] = __stairs__ (a, b, tol); ac = z' * a * z; bc = z' * b; cc = c * z;
end
%%%% control/__sl_tg01hd__.m
function [a, e, b, c, q, z, n] = __sl_tg01hd__ (a, e, b, c, tol = 0)
  [z, n] = __stairs__ (e \ a, e \ b, tol); q = z; a = z' * (e \ a) * z; b = z' * (e \ b); c = c * z; e = eye (rows (a));
end
%%%% control/__sl_tb01id__.m
function [a, b, c, m, s] = __sl_tb01id__ (a, b, c, m = 0)
  if (isempty (m)) m = 0; endif
  [s, ~, ~] = balance (a, "noperm"); s = s(:); a = (a .* s') ./ s; b = b ./ s; c = c .* s';
end
%%%% control/__sl_tg01ad__.m
function [a, e, b, c, l, r] = __sl_tg01ad__ (a, e, b, c, varargin)
  l = r = ones (rows (a), 1);
end
%%%% control/__sl_td04ad__.m
## Transfer functions, one denominator in each row -> state space. One input and one output: the form of MATLAB's tf2ss.
function [a, b, c, d] = __sl_td04ad__ (u, den, index, tol)
  [p, m, ~] = size (u); a = b = c = []; d = zeros (p, m);
  for i = 1:p
    n = index(i); q = den(i,1:n+1) / den(i,1); g = reshape (u(i,:,1:n+1), m, n + 1) / den(i,1);
    d(i,:) = g(:,1)'; r = g(:,2:end) - g(:,1) * q(2:end);                        # what is left over: m x n
    if (p == 1 && m == 1)
      a = [-q(2:end); eye(n-1, n)]; b = eye (n, 1); c = r;
      if (n == 0) a = []; b = zeros (0, 1); c = zeros (1, 0); endif
      return;
    endif
    A = [-q(2:end)', eye(n, n-1)];
    a = blkdiag (a, A); b = [b; r']; c = blkdiag (c, eye (1, n));
  endfor
  a = a(1:sum (index), 1:sum (index)); c = c(1:p, 1:sum (index));
  [a, b, c] = __sl_tb01pd__ (a, b, c, 1e-10, true);
end
%%%% control/__sl_tb04bd__.m
function [num, den] = __sl_tb04bd__ (a, b, c, d, scaled)
  p = rows (c); m = columns (b); num = den = cell (p, m);
  for i = 1:p
    for j = 1:m
      [A, B, C] = __sl_tb01pd__ (a, b(:,j), c(i,:), 0, scaled);
      if (isempty (A)) num{i,j} = d(i,j); den{i,j} = 1; continue; endif
      q = real (poly (A)); z = real (poly (A - B * C)) - q; z(abs (z) < 1e-13 * max (abs (q))) = 0;
      t = z + d(i,j) * q; k = find (t, 1); if (isempty (k)) t = 0; else t = t(k:end); endif
      num{i,j} = t; den{i,j} = q;
    endfor
  endfor
end
%%%% control/__sl_ab08nd__.m
function [z, gain, rk, infz, kr, kl] = __sl_ab08nd__ (a, b, c, d, scaled)
  infz = kr = kl = []; gain = zeros (0, 0); rk = rank ([d; zeros(0, columns (d))]);
  [z, rk] = __sl_ag08bd__ (a, [], b, c, d, scaled);
  if (rows (c) == 1 && columns (b) == 1)
    gain = d; k = 0; v = b; top = max (norm (a, 1), 1);
    while (abs (gain) <= 1e-12 * max (norm (c) * norm (v), eps) && k < rows (a)) gain = c * v; v = a * v; k++; endwhile
    ## only as many zeros as the relative degree leaves
    want = rows (a) - k * (d == 0) ; if (d != 0) want = rows (a); endif
    if (numel (z) > want) [~, o] = sort (abs (z)); z = z(o(1:max (0, want))); endif
  endif
end
%%%% control/__sl_ag08bd__.m
## The zeros of a system (e = []: an ordinary one), or its poles when b, c and d are empty
function [z, rk, infz, kr, kl] = __sl_ag08bd__ (a, e, b, c, d, scaled)
  infz = kr = kl = []; n = rows (a);
  if (isempty (e)) e = eye (n); endif
  if (isempty (b) && isempty (c))
    if (isequal (e, eye (n))) z = eig (a); else z = eig (a, e); z = z(isfinite (z)); endif
    rk = n; return;
  endif
  m = columns (b); p = rows (c);
  if (m != p)                                                                 # make it square with fixed random gains, keep what does not move
    old = rand ("seed"); if (m > p) [z1, z2] = deal (0); X = @(q) deal (b * q, d * q); sz = [m p]; else sz = [p m]; endif
    s = cell (1, 2);
    for k = 1:2
      q = cos ((1:sz(1))' * (1:sz(2)) * (0.7 + k));
      if (m > p) s{k} = __sl_ag08bd__ (a, e, b * q, c, d * q, scaled); else s{k} = __sl_ag08bd__ (a, e, b, q' * c, q' * d, scaled); endif
    endfor
    z = s{1}(arrayfun (@(x) any (abs (s{2} - x) < 1e-6 * (1 + abs (x))), s{1})); rk = min (m, p); return;
  endif
  M = [a, b; c, d]; N = [e, zeros(n, m); zeros(m, n + m)];
  w = -0.7312 - 0.1931i; rk = rank ([a - w * e, b; c, d]) - n;
  z = eig (M, N); z = z(isfinite (z)); top = 1e7 * max (1, max (abs (eig (a, e))(isfinite (eig (a, e)))));
  if (isempty (top)) top = 1e7; endif
  z = z(abs (z) < top);
  if (all (abs (imag (z)) < 1e-9 * (1 + abs (z)))) z = real (z); endif
end
%%%% control/__sl_tg04bx__.m
function gain = __sl_tg04bx__ (a, e, b, c, d, pr, pim, zr, zim)
  s = 1.37 * max (1, max (abs ([pr; pim; zr; zim; 0])));
  gain = real ((c * ((s * e - a) \ b) + d) * prod (s - (pr + 1i * pim)) / prod (s - (zr + 1i * zim)));
end
%%%% control/__sl_ab13bd__.m
function g = __sl_ab13bd__ (a, b, c, d, discrete)
  P = __sl_sb03md__ (a, -b * b', discrete); g = sqrt (max (0, trace (c * P * c' + discrete * d * d')));
end
%%%% control/__sl_ab13dd__.m
## The peak of the frequency response
function [fpeak, gpeak] = __sl_ab13dd__ (a, e, b, c, d, discrete, descriptor, tol, scaled)
  if (! descriptor) e = eye (rows (a)); endif
  p = eig (a, e); p = p(isfinite (p));
  if (discrete) w = [linspace(0, pi, 400)'; abs(angle (p))]; f = @(w) max (svd (c * ((exp (1i * w) * e - a) \ b) + d));
  else q = abs (p); q = [q(q > 0); 1]; w = [0; logspace(log10 (min (q)) - 3, log10 (max (q)) + 3, 500)'; abs(imag (p)); q]; f = @(w) max (svd (c * ((1i * w * e - a) \ b) + d)); endif
  if (any (discrete * (abs (abs (p) - 1) < 1e-10) + ! discrete * (abs (real (p)) < 1e-10 * (1 + abs (p))))) fpeak = [abs(imag (p(1))); 1]; gpeak = [1; 0]; return; endif
  w = unique (w); g = arrayfun (f, w); [top, k] = max (g); at = w(k);
  if (k > 1 && k < numel (w)) [at, v] = fminbnd (@(w) -f (w), w(k-1), w(k+1), optimset ("TolX", 1e-10 * w(k+1))); if (-v >= top) top = -v; else at = w(k); endif; endif
  far = max (svd (d)); fpeak = [at; 1]; gpeak = [top; 1];
  if (! discrete && ! isempty (far) && far >= top * (1 - 1e-12)) fpeak = [1; 0]; gpeak = [far; 1]; endif
end
%%%% control/__sl_ab13ad__.m
function [h, ns] = __sl_ab13ad__ (a, b, c, discrete, alpha, scaled)
  P = __sl_sb03md__ (a, -b * b', discrete); Q = __sl_sb03md__ (a', -c' * c, discrete); h = sort (sqrt (max (0, real (eig (P * Q)))), "descend"); ns = rows (a);
end
%%%% control/__sl_sb03md__.m
## a x + x a' = c, or a x a' - x = c
function [x, scale] = __sl_sb03md__ (a, c, discrete)
  scale = 1; n = rows (a);
  if (! discrete) x = sylvester (a, a', c);
  elseif (n <= 24) x = reshape ((kron (conj (a), a) - eye (n^2)) \ c(:), n, n);
  else x = -c; t = a; for k = 1:60, d = t * x * t'; x += d; t = t * t; if (norm (d, 1) <= eps * norm (x, 1)) break; endif; endfor; endif
  if (issymmetric (c, 1e-12 * norm (c, 1))) x = (x + x') / 2; endif
end
%%%% control/__sl_sb03od__.m
function [u, scale] = __sl_sb03od__ (a, b, discrete)
  scale = 1; x = __sl_sb03md__ (a.', -b.' * b, discrete); u = chol ((x + x') / 2 + 0 * eye (rows (x)));
end
%%%% control/__sl_sb04md__.m
function x = __sl_sb04md__ (a, b, c)
  x = sylvester (a, b, c);
end
%%%% control/__sl_sb04qd__.m
function x = __sl_sb04qd__ (a, b, c)
  x = reshape ((eye (numel (c)) + kron (b.', a)) \ c(:), size (c));
end
%%%% control/__sl_sg03ad__.m
function [x, scale] = __sl_sg03ad__ (a, e, c, discrete)
  scale = 1;
  if (discrete) y = __sl_sb03md__ (e \ a, (e \ c) / e', true); else y = __sl_sb03md__ (e \ a, (e \ c) / e', false); endif
  x = y;
end
%%%% control/__sl_sb02od__.m
## The stabilizing solution of the Riccati equation, continuous or discrete; l: the poles of the closed loop
function [x, l] = __sl_sb02od__ (a, b, q, r, s, discrete, cross)
  n = rows (a);
  if (! cross) s = zeros (size (b)); endif
  A = a - b * (r \ s'); Q = q - s * (r \ s'); G = b * (r \ b');
  if (discrete)
    P = Q; X = A;                                                             # the doubling algorithm: also for a singular matrix a
    for k = 1:100
      M = eye (n) + G * P; W = M \ X; G1 = G + X * (M \ G) * X'; P1 = P + X' * P * W; X1 = X * W;
      done = norm (P1 - P, 1) <= 4 * eps * norm (P1, 1); P = P1; G = G1; X = X1;
      if (done || ! all (isfinite (P(:)))) break; endif
    endfor
    if (! all (isfinite (P(:)))) error ("dare: there is no stabilizing solution"); endif
    x = (P + P') / 2; l = eig (a - b * ((r + b' * x * b) \ (b' * x * a + s')));
  else
    [U, T] = schur ([A, -G; -Q, -A'], "a"); e = real (eig (T(1:n,1:n)));
    if (any (e >= 0) || rcond (U(1:n,1:n)) < eps) error ("care: there is no stabilizing solution"); endif
    x = real (U(n+1:end,1:n) / U(1:n,1:n)); x = (x + x') / 2; l = eig (a - b * (r \ (b' * x + s')));
  endif
end
%%%% control/__sl_sg02ad__.m
function [x, l] = __sl_sg02ad__ (a, e, b, q, r, s, discrete, cross)
  if (! cross) s = zeros (size (b)); endif
  [y, l] = __sl_sb02od__ (e \ a, e \ b, q, r, s, discrete, true); x = (e' \ y) / e; x = (x + x') / 2;
end
%%%% control/__sl_sb01bd__.m
## Poles of a + b f where they are wanted (Varga's way over the Schur form); poles to the left of alpha stay
function [f, nfp, nap, nup, z] = __sl_sb01bd__ (a, b, wr, wi, discrete, alpha, tol)
  n = rows (a); m = columns (b); want = wr + 1i * wi; f = zeros (m, n); nup = 0; z = eye (n);
  if (discrete) stays = @(e) abs (e) < alpha; else stays = @(e) real (e) < alpha; endif
  if (m == 1 && numel (want) == n)                                            # one input: there is only one answer
    k = ctrb_free (a, b, want); f = -k; nfp = 0; nap = n; return;
  endif
  [z, T] = schur (a, "real"); e = eig (T); keep = stays (e); nfp = sum (keep);
  if (any (keep)) [z, T] = ordschur (z, T, double (keep)); endif
  todo = want; at = n; nap = 0; low = nfp;
  while (at > low && ! isempty (todo))
    two = at > low + 1 && T(at,at-1) != 0; G = z' * b;
    pair = find (imag (todo) != 0, 1); lone = find (imag (todo) == 0);
    if (! two && ! isempty (lone))
      k = at; g = G(k,:);
      if (norm (g) <= 1e-12 * max (norm (b), eps)) nup++; at--; continue; endif
      [~, q] = min (abs (todo(lone) - T(k,k))); p = todo(lone(q)); todo(lone(q)) = []; F = pinv (g) * (p - T(k,k)); used = 1;
    else
      if (at == low + 1) break; endif
      k = at-1:at; A = T(k,k); g = G(k,:);
      if (! isempty (pair)) p = [todo(pair); conj(todo(pair))]; q = find (abs (todo - p(2)) < 1e-9 * (1 + abs (p(2))) & (1:numel (todo))' != pair, 1); todo([pair, q]) = [];
      else p = todo(1:2); todo(1:2) = []; endif
      [U, S, V] = svd (g); v = V(:,1);
      if (S(1) <= 1e-12 * max (norm (b), eps)) nup += 2; at -= 2; continue; endif
      if (rank (g) > 1) if (imag (p(1))) R = [real(p(1)), imag(p(1)); -imag(p(1)), real(p(1))]; else R = diag (real (p)); endif; F = pinv (g) * (R - A);
      else F = -v * ctrb_free (A, g * v, p); endif
      used = 2;
    endif
    f += F * z(:,k)'; T(:,k) += G * F; nap += used;
    [q, T] = schur (T, "real"); z = z * q; e = eig (T);
    done = [want(! ismember (1:numel (want), []))]; mark = false (n, 1);       # those that are where they should be go to the top
    for w = [done(:); e(false)].'
      [d, i] = min (abs (e - w) + 1e9 * mark); if (d < 1e-6 * (1 + abs (w)) && ! any (abs (todo - w) < 1e-12)) mark(i) = true; endif
    endfor
    if (sum (mark) + nfp > low) low = min (n, nfp + nap); s = double (mark | stays (e)); if (any (s)) [z, T] = ordschur (z, T, s); endif; endif
    at = n;
  endwhile
end
function k = ctrb_free (a, b, p)
  n = rows (a); C = b; for i = 2:n, C = [b, a * C]; endfor
  if (rcond (C) < eps) error ("place: the system cannot be controlled"); endif
  q = real (poly (p)); M = zeros (n); for c = q, M = M * a + c * eye (n); endfor
  k = (C.' \ eye (n)(:,n)).' * M;
end
%%%% control/__sl_tg01fd__.m
function [a, e, b, c, ranke, rnka22, q, z] = __sl_tg01fd__ (a, e, b, c, varargin)
  ranke = rank (e); rnka22 = 0; q = z = eye (rows (a));
end
%%%% control/__sl_sb10jd__.m
function [a, b, c, d] = __sl_sb10jd__ (a, b, c, d, e)
  if (rcond (e) < eps) error ("ss: a descriptor system with a singular matrix E cannot be changed into an ordinary one in this lab"); endif
  a = e \ a; b = e \ b;
end
%%%% control/__sl_mb03rd__.m
function [t, s, blksz] = __sl_mb03rd__ (t, s, condmax)
  blksz = rows (t);
end
%%%% image/__img__.m
## Calls octave-image.js: the word, the picture's rows and columns, more whole numbers, and all data in one list
function v = __img__ (name, more, varargin)
  s = size (varargin{1});
  v = __foct_call__ (["image " name sprintf(" %d", s(1), s(2)) sprintf(" %.17g", more)], cell2mat (cellfun (@(x) double (x(:)), varargin(:), "UniformOutput", false)));
end
%%%% image/__conn__.m
## The neighbours that count: a number (4, 8 ...) or a mask, as a mask of three by three
function m = __conn__ (conn, name = "conndef")
  if (isscalar (conn) && isnumeric (conn))
    switch (double (conn))
      case 4, m = logical ([0 1 0; 1 1 1; 0 1 0]);
      case 8, m = true (3);
      case {6, 18, 26}, error ("%s: this lab has it for pictures (4 or 8 neighbours), not for volumes", name);
      otherwise, error ("conndef: CONN must be in the set [4 8 6 18 26]");
    endswitch
  else
    m = conndef (conn) != 0;
    if (ndims (m) > 2) error ("%s: this lab has it for pictures (4 or 8 neighbours), not for volumes", name); endif
  endif
  if (any (size (m) != 3)) t = false (3); t(2+(1:rows (m))-(rows (m)+1)/2, 2+(1:columns (m))-(columns (m)+1)/2) = m; m = t; endif
end
%%%% image/conndef.m
function mask = conndef (varargin)
  if (nargin < 1 || nargin > 2) print_usage (); endif
  if (nargin == 1)
    conn = varargin{1};
    if (isscalar (conn) && isnumeric (conn))
      [x, y, z] = ndgrid (-1:1); d = abs (x) + abs (y) + abs (z);
      switch (double (conn))
        case 4, mask = d(:,:,2) <= 1;
        case 8, mask = true (3);
        case 6, mask = d <= 1;
        case 18, mask = d <= 2;
        case 26, mask = true (3, 3, 3);
        otherwise, error ("conndef: CONN must be in the set [4 8 6 18 26]");
      endswitch
    elseif (isnumeric (conn) || islogical (conn))
      if (any (size (conn) != 3 & size (conn) != 1) || isempty (conn)) error ("conndef: CONN is not a 1x1x...x1 or 3x3x...x3 matrix, or a scalar"); endif
      if (any (conn(:) != 0 & conn(:) != 1)) error ("conndef: CONN must be a logical matrix"); endif
      mask = logical (conn);
      if (! mask((end + 1) / 2)) error ("conndef: CONN center is not true"); endif
      if (any (mask(:) != mask(end:-1:1)(:))) error ("conndef: CONN is not symmetric relative to its center"); endif
      return;
    else
      error ("conndef: CONN must either be a logical array or a numeric scalar");
    endif
  else
    [n, type] = varargin{:};
    if (! isscalar (n) || n < 1 || n != fix (n)) error ("conndef: NDIMS must be a positive integer"); endif
    sz = 3 * ones (1, max (2, n)); if (n == 1) sz = [3 1]; endif
    switch (type)
      case "maximal", mask = true (sz);
      case "minimal"
        g = cell (1, numel (sz)); [g{:}] = ind2sub (sz, reshape (1:prod (sz), sz)); d = zeros (sz); for k = 1:n, d += abs (g{k} - 2); endfor
        mask = d <= 1;
      otherwise, error ("conndef: invalid TYPE of connectivity '%s'", type);
    endswitch
  endif
  mask = double (mask);
end
%%%% image/iptcheckconn.m
function iptcheckconn (conn, func, var, pos = 0)
  if (nargin < 3) print_usage (); endif
  try
    conndef (conn);
  catch e
    t = regexprep (e.message, "^.*?CONN ", "");
    if (pos) error ("%s: %s, at pos %i, %s", func, var, pos, t); else error ("%s: %s %s", func, var, t); endif
  end_try_catch
end
%%%% image/__morph__.m
function im = __morph__ (name, im, se, varargin)
  erode = strcmp (name, "imerode");
  if (! isnumeric (im) && ! islogical (im)) error ("%s: IM must be a numeric or logical array", name); endif
  shape = "same"; for a = varargin, if (ischar (a{1}) && ! strcmp (a{1}, "ispacked") && ! strcmp (a{1}, "notpacked")) shape = a{1}; endif; endfor
  if (iscell (se) || (isobject (se) && numel (se) > 1))
    for k = 1:numel (se), im = __morph__ (name, im, se(k), varargin{:}); endfor
    return;
  endif
  if (isobject (se)) nh = getnhood (se); high = double (getheight (se));
  else
    if (any (se(:) != 0 & se(:) != 1)) error ("%s: SE must be a strel object or a matrix of 0's and 1's", name); endif
    nh = se != 0; high = zeros (size (nh));
  endif
  if (ndims (nh) > 2) error ("%s: this lab has it for flat structuring elements in pictures, not in volumes", name); endif
  is = class (im); sz = size (im); [p, q] = size (nh); x = double (im);
  if (! strcmp (shape, "same"))
    full = strcmp (shape, "full"); if (! full && ! strcmp (shape, "valid")) error ("%s: invalid SHAPE '%s'", name, shape); endif
    if (erode) none = Inf; else none = -Inf; endif
    a = floor (([p q] + 1) / 2) - 1; b = [p q] - 1 - a; if (! erode) [a, b] = deal (b, a); endif
    if (full) y = none * ones ([sz(1:2) + a + b, sz(3:end)]); y(b(1)+(1:sz(1)), b(2)+(1:sz(2)), :) = x(:,:,:); x = y; endif
  endif
  s = size (x); planes = max (1, numel (x) / max (1, s(1) * s(2)));
  x = reshape (__img__ ("morph", [planes, p, q, ! erode], reshape (x, s(1), []), nh, high)(:), s);
  if (! strcmp (shape, "same") && ! full) x = x(1+a(1):end-b(1), 1+a(2):end-b(2), :); endif
  if (strcmp (is, "logical")) im = x > 0.5; else im = cast (x, is); endif
end
%%%% image/imerode.m
function im = imerode (im, se, varargin)
  if (nargin < 2) print_usage (); endif
  im = __morph__ ("imerode", im, se, varargin{:});
end
%%%% image/imdilate.m
function im = imdilate (im, se, varargin)
  if (nargin < 2) print_usage (); endif
  im = __morph__ ("imdilate", im, se, varargin{:});
end
%%%% image/__spatial_filtering__.m
function y = __spatial_filtering__ (A, domain, method, S, arg = 0)
  if (nargin < 4) print_usage (); endif
  what = find (strcmp (method, {"ordered", "range", "median", "std", "entropy"})) - 1;
  if (isempty (what)) error ("__spatial_filtering__: unknown method '%s'.", method); endif
  if (! size_equal (domain, S)) error ("__spatial_filtering__: DOMAIN and S must have same size"); endif
  if (ndims (domain) > 2 || ndims (A) > 3) error ("%s: this lab has it for pictures, not for volumes", method); endif
  is = class (A); [m, n, k] = size (A); [p, q] = size (domain); if (what == 4 && strcmp (is, "int8")) A = double (A) + 128; endif
  y = reshape (__img__ ("spatial", [k, p, q, what, arg], reshape (A, m, []), domain, S), m - p + 1, [], k);
  if (what < 3) if (strcmp (is, "logical")) y = y > 0.5; else y = cast (y, is); endif; endif
end
%%%% image/bwlabel.m
function [L, n] = bwlabel (bw, conn = 8)
  if (nargin < 1) print_usage (); endif
  if (ndims (bw) != 2) error ("bwlabel: BW must be a 2-D matrix"); endif
  if (! any (conn == [4 6 8])) error ("bwlabel: N must be either 4, 6, or 8"); endif
  if (conn == 6) conn = logical ([1 1 0; 1 1 1; 0 1 1]); endif
  [L, n] = bwlabeln (bw, conn);
end
%%%% image/bwlabeln.m
function [L, n] = bwlabeln (bw, conn = 8)
  if (nargin < 1) print_usage (); endif
  if (! isnumeric (bw) && ! islogical (bw)) error ("bwlabeln: BW must be a numeric or logical array"); endif
  if (ndims (bw) > 2) error ("bwlabeln: this lab has it for pictures, not for volumes"); endif
  v = __img__ ("label", [3 3], bw != 0, __conn__ (conn, "bwlabeln")); n = v(end); L = reshape (v(1:end-1), size (bw));
end
%%%% image/bwconncomp.m
function cc = bwconncomp (bw, conn = 8)
  if (nargin < 1) print_usage (); endif
  if (! isnumeric (bw) && ! islogical (bw)) error ("bwconncomp: BW must be a numeric or logical array"); endif
  [L, n] = bwlabeln (bw, conn); k = find (L); [l, o] = sort (L(k)); k = k(o);
  if (n) list = mat2cell (k(:), accumarray (l(:), 1), 1)'; else list = cell (1, 0); endif
  if (isequal (conn != 0, true (3))) conn = 8; elseif (isequal (conn != 0, logical ([0 1 0; 1 1 1; 0 1 0]))) conn = 4; endif
  cc = struct ("ImageSize", size (bw), "NumObjects", n, "PixelIdxList", {list}, "Connectivity", conn);
end
%%%% image/bwareaopen.m
function bw = bwareaopen (bw, lim, conn = 8)
  if (nargin < 2) print_usage (); endif
  if (! isnumeric (bw) && ! islogical (bw)) error ("bwareaopen: image BW must be a numeric or logical array"); endif
  if (! isscalar (lim) || lim < 0) error ("bwareaopen: LIM must be a non-negative scalar integer"); endif
  [L, n] = bwlabeln (bw, conn); bw = bw != 0;
  if (n) small = [false; accumarray(L(L > 0)(:), 1, [n 1]) < lim]; bw(small(L + 1)) = false; endif
end
%%%% image/bwfill.m
function [out, idx] = bwfill (bw, varargin)
  if (nargin < 2) print_usage (); endif
  bw = bw != 0; [m, n] = size (bw); conn = 8;
  if (ischar (varargin{1}))
    if (! strcmpi (varargin{1}, "holes")) error ("bwfill: the only string argument is \"holes\""); endif
    if (nargin > 2) conn = varargin{2}; endif
    if (conn == 4) other = 8; else other = 4; endif
    p = true (m + 2, n + 2); p(2:end-1,2:end-1) = bw; edge = false (size (p)); edge([1 end],:) = true; edge(:,[1 end]) = true; q = p & ! edge;
    f = reshape (__img__ ("fill", [3 3 1], q, __conn__ (other), 1), size (p)); f = f(2:end-1,2:end-1) != 0;
    out = bw | ! f;
  else
    if (nargin < 3) print_usage (); endif
    c = varargin{1}(:); r = varargin{2}(:); if (nargin > 3) conn = varargin{3}; endif
    if (! any (conn == [4 8])) error ("bwfill: connectivity must be 4 or 8"); endif
    ok = r >= 1 & r <= m & c >= 1 & c <= n; s = sub2ind ([m n], round (r(ok)), round (c(ok))); if (conn == 8) other = 4; else other = 8; endif
    out = reshape (__img__ ("fill", [3 3 numel(s)], bw, __conn__ (other), s), m, n) != 0;            # CONN is that of the objects
  endif
  idx = find (out != bw);
end
%%%% image/bwdist.m
function [d, idx] = bwdist (bw, method = "euclidean")
  if (nargin < 1) print_usage (); endif
  how = find (strncmpi (method, {"euclidean", "cityblock", "chessboard", "quasi-euclidean"}, max (2, numel (method)))) - 1;
  if (isempty (how)) error ("bwdist: unknown METHOD '%s'", method); endif
  v = __img__ ("distance", how(1), bw != 0); k = numel (bw);
  d = single (reshape (v(1:k), size (bw))); idx = uint32 (reshape (v(k+1:end) + 1, size (bw)));
end
%%%% image/imreconstruct.m
function im = imreconstruct (marker, mask, conn = 8)
  if (nargin < 2) print_usage (); endif
  if (! strcmp (class (marker), class (mask))) error ("imreconstruct: MARKER and MASK must be of same class"); endif
  if (! size_equal (marker, mask)) error ("imreconstruct: MARKER and MASK must be of equal size"); endif
  if (any (marker(:) > mask(:))) error ("imreconstruct: each element of MARKER must be <= to the corresponding element of MASK"); endif
  is = class (mask); im = reshape (__img__ ("reconstruct", [3 3], marker, mask, __conn__ (conn, "imreconstruct")), size (mask));
  if (strcmp (is, "logical")) im = im != 0; else im = cast (im, is); endif
end
%%%% image/hough_line.m
function [H, bins] = hough_line (I, theta = (-90:90) * pi / 180)
  if (nargin < 1) print_usage (); endif
  k = 2 * ceil (sqrt ((rows (I) - 1)^2 + (columns (I) - 1)^2)) + 1; bins = (1:k) - ceil (k / 2);
  H = reshape (__img__ ("hough", numel (theta), I, theta), k, []);
end
%%%% image/nonmax_suppress.m
function out = nonmax_suppress (Es, Eo, low = 0, high = 0)
  if (nargin != 2 && nargin != 4) print_usage (); endif
  out = reshape (__img__ ("thin", nargin == 4, Es, Eo, [low; high]), size (Es)); if (nargin == 4) out = out != 0; endif
end
%%%% image/__boundary__.m
function b = __boundary__ (bw, conn = 8)
  b = reshape (__img__ ("border", conn, bw != 0), [], 2);
end
%%%% image/watershed.m
function L = watershed (im, conn = 8)
  if (nargin < 1) print_usage (); endif
  if (! isnumeric (im) && ! islogical (im)) error ("watershed: IM must be a numeric or logical array"); endif
  L = reshape (__img__ ("watershed", [3 3], im, __conn__ (conn, "watershed")), size (im));
end
%%%% image/__bilateral__.m
function y = __bilateral__ (im, sd, sr, s)
  [m, n, k] = size (im); y = reshape (__img__ ("bilateral", [k sd sr s], reshape (im, m, [])), m - 2 * s, n - 2 * s, k); y = cast (y, class (im));
end
%%%% image/__graycomatrix__.m
function P = __graycomatrix__ (x, offset, levels, symmetric)
  P = zeros (levels, levels, rows (offset)); [m, n] = size (x);
  for k = 1:rows (offset)
    dy = offset(k,1); dx = offset(k,2); r = max (1, 1 - dy):min (m, m - dy); c = max (1, 1 - dx):min (n, n - dx);
    a = x(r,c); b = x(r+dy,c+dx); ok = ! isnan (a) & ! isnan (b); G = accumarray ([a(ok)(:), b(ok)(:)] + 1, 1, [levels levels]);
    if (symmetric) G += G'; endif
    P(:,:,k) = G;
  endfor
end
%%%% image/__eps__.m
function y = __eps__ (x)
  y = eps (x);
end
%%%% image/intlut.m
function B = intlut (A, lut)
  if (nargin != 2) print_usage (); endif
  if (! any (strcmp (class (A), {"uint8", "uint16", "int16"}))) error ("intlut: A must be a uint8, uint16, or int16 array"); endif
  if (! strcmp (class (A), class (lut))) error ("intlut: A and LUT must be of same class"); endif
  k = 65536; if (isa (A, "uint8")) k = 256; endif
  if (! isvector (lut) || numel (lut) != k) error ("intlut: LUT must have %d elements for images of class %s", k, class (A)); endif
  B = reshape (lut(double (A) + 1 + 32768 * isa (A, "int16")), size (A));
end
%%%% communications/__errcore__.m
function [num, rate] = __errcore__ (a, b)
  d = double (bitxor (a, b)); num = zeros (size (d)); while (any (d(:))) num += mod (d, 2); d = floor (d / 2); endwhile
  rate = sum (num(:)) / numel (num);
end
%%%% communications/isgalois.m
function r = isgalois (x)
  r = false;
end
%%%% communications/isprimitive.m
function r = isprimitive (a)
  r = false (size (a));
  for k = 1:numel (a)
    p = double (a(k)); m = floor (log2 (p)); if (m < 1 || ! mod (p, 2)) continue; endif
    s = 1; n = 0; do, s *= 2; if (s >= 2^m) s = bitxor (s, p); endif; n++; until (s == 1 || n >= 2^m)
    r(k) = s == 1 && n == 2^m - 1;
  endfor
end
%%%% communications/primpoly.m
function pr = primpoly (m, varargin)
  if (nargin < 1) print_usage (); endif
  opt = "min"; show = true;
  for a = varargin, if (ischar (a{1})) if (strcmp (a{1}, "nodisplay")) show = false; else opt = a{1}; endif; else opt = a{1}; endif; endfor
  all_ = (2^m+1:2:2^(m+1)-1)'; all_ = all_(isprimitive (all_));
  if (isnumeric (opt)) pr = all_(arrayfun (@(p) sum (dec2bin (p) == "1") == opt, all_)); elseif (strcmp (opt, "all")) pr = all_; elseif (strcmp (opt, "max")) pr = all_(end); else pr = all_(1); endif
  if (show)
    printf ("\nPrimitive polynomial(s) =\n\n");
    for p = pr', d = find (dec2bin (p) == "1"); e = floor (log2 (p)) + 1 - d; s = arrayfun (@(x) ifelse_ (x), e, "UniformOutput", false); printf ("%s\n", strjoin (s, "+")); endfor
    printf ("\n");
  endif
end
function s = ifelse_ (e)
  if (e == 0) s = "1"; elseif (e == 1) s = "D"; else s = sprintf ("D^%d", e); endif
end
%%%% communications/cyclgen.m
function [H, G] = cyclgen (n, p, opt = "system")
  if (nargin < 2) print_usage (); endif
  if (isscalar (p) && p > 1) p = fliplr (dec2bin (p) - "0"); endif
  p = p(:)'; k = n - numel (p) + 1; [~, r] = deconv_ ([1, zeros(1, n-1), 1], fliplr (p)); if (any (r)) error ("cyclgen: generator polynomial does not produce cyclic code"); endif
  m = n - k; G = zeros (k, n);
  for i = 1:k, G(i,i:i+m) = p; endfor
  if (strcmp (opt, "system"))
    R = zeros (k, m); for i = 1:k, x = zeros (1, m + i); x(1) = 1; [~, q] = deconv_ (x, fliplr (p)); q = q(end-m+1:end); R(i,:) = fliplr (q); endfor
    G = [R, eye(k)]; H = [eye(m), R'];
  else
    q = deconv_ ([1, zeros(1, n-1), 1], fliplr (p)); H = zeros (m, n); for i = 1:m, H(i,i:i+k) = q; endfor
  endif
end
function [q, r] = deconv_ (a, b)
  r = mod (a, 2); b = b(find (b, 1):end); q = zeros (1, max (1, numel (a) - numel (b) + 1));
  for i = 1:numel (a) - numel (b) + 1, if (r(i)) q(i) = 1; r(i:i+numel (b)-1) = mod (r(i:i+numel (b)-1) + b, 2); endif; endfor
end
%%%% communications/cyclpoly.m
function p = cyclpoly (n, k, varargin)
  if (nargin < 2) print_usage (); endif
  opt = "min"; vec = false; for a = varargin, if (ischar (a{1}) && any (strcmp (a{1}, {"vector", "polynomial"}))) vec = strcmp (a{1}, "vector"); else opt = a{1}; endif; endfor
  m = n - k; c = (2^m+1:2:2^(m+1)-1)'; good = [];
  for x = c', b = dec2bin (x) - "0"; r = [1, zeros(1, n-1), 1]; for i = 1:n - m + 1, if (r(i)) r(i:i+m) = mod (r(i:i+m) + b, 2); endif; endfor; if (! any (r)) good(end+1,1) = x; if (strcmp (opt, "min") && 1) endif; endif; endfor
  if (isempty (good)) error ("cyclpoly: no generator polynomial"); endif
  w = arrayfun (@(x) sum (dec2bin (x) == "1"), good);
  if (isnumeric (opt)) p = good(w == opt); elseif (strcmp (opt, "all")) p = good; elseif (strcmp (opt, "max")) [~, i] = max (w); p = good(i); else [~, i] = min (w); p = good(i); endif
  if (vec) p = cell2mat (arrayfun (@(x) fliplr (dec2bin (x, m + 1) - "0"), p, "UniformOutput", false)); endif
end
%%%% communications/syndtable.m
function T = syndtable (H)
  [m, n] = size (H); T = zeros (2^m, n); done = false (2^m, 1); done(1) = true; w = 2 .^ (m-1:-1:0);
  for k = 1:n
    for c = nchoosek (1:n, k)', s = w * mod (sum (H(:,c'), 2), 2) + 1; if (! done(s)) done(s) = true; T(s,c) = 1; endif; endfor
    if (all (done)) break; endif
  endfor
end
%%%% communications/__gfweight__.m
function w = __gfweight__ (G)
  [k, n] = size (G); w = n; for x = 1:2^k-1, w = min (w, sum (mod ((dec2bin (x, k) - "0") * G, 2))); endfor
end
%%%% communications/genqamdemod.m
function z = genqamdemod (y, c)
  if (nargin != 2) print_usage (); endif
  [~, z] = min (abs (y(:) - c(:).'), [], 2); z = reshape (z - 1, size (y));
end
%%%% optim/__max_nargin_optim__.m
function n = __max_nargin_optim__ (f)
  if (ischar (f)) f = str2func (f); endif
  n = abs (nargin (f));
end
%%%% optim/__disna_optim__.m
function s = __disna_optim__ (job, d, varargin)
  d = d(:); n = numel (d); s = zeros (n, 1); for k = 1:n, o = d; o(k) = []; if (isempty (o)) s(k) = Inf; else s(k) = min (abs (o - d(k))); endif; endfor
end
%%%% optim/numgradient.m
function d = numgradient (f, args, which = 1)
  x = args{which}; y0 = feval (f, args{:}); d = zeros (numel (y0), numel (x));
  for k = 1:numel (x), h = eps^(1/3) * max (1, abs (x(k))); a = b = args; a{which}(k) += h; b{which}(k) -= h; d(:,k) = (feval (f, a{:})(:) - feval (f, b{:})(:)) / (2 * h); endfor
end
%%%% optim/numhessian.m
function H = numhessian (f, args, which = 1)
  x = args{which}; n = numel (x); H = zeros (n); h = eps^(1/4) * max (1, abs (x(:)));
  g = @(y) feval (f, args{1:which-1}, reshape (y, size (x)), args{which+1:end}); x = x(:); I = eye (n);
  for i = 1:n, for j = i:n, a = h(i) * I(:,i); b = h(j) * I(:,j); H(i,j) = H(j,i) = (g (x+a+b) - g (x+a-b) - g (x-a+b) + g (x-a-b)) / (4 * h(i) * h(j)); endfor; endfor
end
%%%% struct/fields2cell.m
function c = fields2cell (s, names)
  c = cell (numel (names), numel (s)); for k = 1:numel (names), c(k,:) = {s.(names{k})}; endfor
end
%%%% struct/fieldempty.m
function r = fieldempty (s, name)
  r = reshape (cellfun (@isempty, {s.(name)}), size (s));
end
%%%% struct/cell2fields.m
function s = cell2fields (c, names, dim, s = struct ())
  if (nargin < 4) s = repmat (struct (), size (c, 3 - dim), 1); endif
  for k = 1:numel (names), if (dim == 1) v = c(k,:); else v = c(:,k)'; endif; [s(1:numel (v)).(names{k})] = v{:}; endfor
end
%%%% struct/structcat.m
function s = structcat (dim, varargin)
  s = cat (dim, varargin{:});
end
%%%% miscellaneous/partcnt.m
function n = partcnt (n)
  for k = 1:numel (n), p = [1, zeros(1, n(k))]; for i = 1:n(k), for j = i:n(k), p(j+1) += p(j-i+1); endfor; endfor; n(k) = p(end); endfor
end
%%%% miscellaneous/sample.m
function varargout = sample (n, varargin)
  k = numel (varargin); varargout = cell (1, k); for i = 1:k, v = varargin{i}; varargout{i} = v(randi (numel (v), n, 1)); endfor
end
%%%% miscellaneous/cell2cell.m
function r = cell2cell (c, dim)
  sz = size (c); sz(dim) = 1; k = arrayfun (@(n) ones (1, n), size (c), "UniformOutput", false); k{dim} = size (c, dim); k(1:numel (sz) != dim) = arrayfun (@(n) ones (1, n), size (c)(1:numel (sz) != dim), "UniformOutput", false);
  if (dim == 1) r = arrayfun (@(i) c(i,:), 1:rows (c), "UniformOutput", false)'; else r = arrayfun (@(i) c(:,i), 1:columns (c), "UniformOutput", false); endif
end
%%%% statistics/editDistance.m
function d = editDistance (a, b)
  if (ischar (a)) a = {a}; endif
  if (ischar (b)) b = {b}; endif
  d = zeros (numel (a), numel (b));
  for i = 1:numel (a), for j = 1:numel (b)
    s = a{i}; t = b{j}; p = 0:numel (t);
    for x = 1:numel (s), q = x; for y = 1:numel (t), q(y+1) = min ([p(y+1)+1, q(y)+1, p(y)+(s(x) != t(y))]); endfor; p = q; endfor
    d(i,j) = p(end);
  endfor; endfor
end
%%%% nnet/finite.m
function r = finite (x)
  r = isfinite (x);
end
%%%% symbolic/replace/private/python_ipc_driver.m
## The symbolic package asks Python's SymPy. Here Python runs in the same worker (octave-worker.js) and stays there.
function [A, info] = python_ipc_driver (what, cmd, varargin)
  persistent ready = false;
  info = struct ("raw", "", "prelines", 0);
  if (strcmp (what, "reset")) A = true; ready = false; return; endif
  if (! ready) ask_python (python_header ()); ready = true; endif
  info.raw = ask_python (strjoin (python_copy_vars_to ("_ins", true, varargin{:}), "\n"));
  A = answer (info.raw);
  if (iscell (A) && strcmp (A{1}, "INTERNAL_PYTHON_ERROR")) return; endif
  info.raw = ask_python (strjoin ([cmd(:)', {"_outs = _fcn(_ins)"}, python_copy_vars_from("_outs")(:)'], "\n"));
  A = answer (info.raw);
end
function A = answer (out)
  k = strfind (out, "<output_block>");
  if (isempty (k)) error ("symbolic: no answer from Python:\n%s", out); endif
  A = extractblock (out(k(1):end));
end
function out = ask_python (code)
  fid = fopen ("/tmp/python", "w"); fputs (fid, code); fputs (fid, "\n"); fclose (fid);
  __foct_tell__ ("python");
  out = fileread ("/tmp/python");
  if (strncmp (out, "NO PYTHON", 9)) error ("symbolic: write \"pkg load symbolic\" on a line of its own at the beginning"); endif
end
