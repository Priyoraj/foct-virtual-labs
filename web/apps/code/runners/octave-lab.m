The lab's own functions for GNU Octave: octave-worker.js writes each part below into the folder /lab, the first on Octave's
path. They run what is typed, and hand errors, variables and figures to the page through the device /dev/foct.
%%%% __foct_start__.m
function __foct_start__ ()
  page_screen_output (false);
  page_output_immediately (true);
  warning ("off", "Octave:gnuplot-graphics");
  warning ("off", "Octave:possible-matlab-short-circuit-operator");         # | and & in conditions: normal in MATLAB
  missing_function_hook ("__foct_missing__");
  ## a first figure that nobody sees: what is slow or warns only once is over before a program runs
  s = warning ("off", "all");
  h = figure ("visible", "off");
  plot (0, 0);
  close (h);
  warning (s);
end
%%%% __foct_missing__.m
## What Octave adds to "'name' undefined": why a function is not there.
function text = __foct_missing__ (name, varargin)
  parts = {"statistics", "fcnnpredict fcnntrain libsvmread libsvmwrite svmpredict svmtrain";
           "communications", "bchdeco bchenco gdet gdiag gexp gf gfilter ginv ginverse glog glu gprod grank greshape gsqrt gsum gsumsq rsdec rsenc";
           "signal", "__ultrwin__ cl2bp"; "optim", "__bfgsmin"; "geometry", "mexclipper polybool_mrf"; "miscellaneous", "partint text_waitbar";
           "image", "__custom_gaussian_smoothing__ __text_to_pixels__ graycomatrix_old rotate_scale"; "control", "__control_slicot_functions__"};
  text = "";
  for k = 1:rows (parts)
    if (any (strcmp (name, strsplit (parts{k,2}, " "))) || (k == rows (parts) && strncmp (name, "__sl_", 5)))
      text = sprintf ("This function belongs to a part of the package %s that is written in C++ or Fortran. That part does not exist for browsers.", parts{k,1});
      return;
    endif
  endfor
  try
    text = __unimplemented__ (name);
  catch
  end_try_catch
end
%%%% ginput.m
function varargout = ginput (varargin)
  error ("ginput: a click into a figure cannot be read in this lab. Write the points into the program, or ask for them with input ().");
end
%%%% waitforbuttonpress.m
function b = waitforbuttonpress ()
  b = 1;
  pause ();
end
%%%% uicontrol.m
function h = uicontrol (varargin)
  error ("uicontrol: windows with buttons and fields (GUIDE, uicontrol) are not possible in this lab. input (), inputdlg (), menu () and questdlg () ask the user.");
end
%%%% listdlg.m
## [SELECTED, OK] = listdlg ("ListString", TEXTS, ...): a choice from a list, by its number
function [k, ok] = listdlg (varargin)
  texts = {}; ask = "Select a number: "; k = []; ok = 0;
  for i = 1:2:numel (varargin) - 1
    if (strcmpi (varargin{i}, "ListString")) texts = varargin{i+1}; endif
    if (strcmpi (varargin{i}, "PromptString")) ask = [varargin{i+1} " "]; endif
  endfor
  if (ischar (texts)) texts = cellstr (texts); endif
  for i = 1:numel (texts) printf ("  [%2d] %s\n", i, texts{i}); endfor
  k = str2num (input (ask, "s"));
  k = k(k >= 1 & k <= numel (texts) & k == fix (k));
  ok = ! isempty (k);
end
%%%% __foct_tell__.m
function __foct_tell__ (text)
  fid = fopen ("/dev/foct", "w");
  fputs (fid, [text "\n"]);
  fclose (fid);
end
%%%% __foct_run__.m
## Runs the command in /tmp/command in the base workspace. What goes wrong is told to the page, never thrown.
function __foct_run__ ()
  problem = [];
  try
    evalin ("base", fileread ("/tmp/command"));
  catch problem
  end_try_catch
  fflush (stdout);
  fflush (stderr);
  try
    if (! isempty (get (0, "children")))
      drawnow ();
    endif
    __foct_tell__ (["figures " sprintf("%d ", sort (get (0, "children")))]);
  catch e
    if (isempty (problem)) problem = e; endif
  end_try_catch
  if (! isempty (problem))
    __foct_problem__ (problem);
  endif
  __foct_vars__ ();
end
%%%% __foct_problem__.m
function __foct_problem__ (e)
  j = @__foct_json__;
  s = "";
  for f = e.stack(:)'
    s = [s sprintf("{\"file\":%s,\"name\":%s,\"line\":%d,\"column\":%d},", j (f.file), j (f.name), f.line, f.column)];
  endfor
  fid = fopen ("/tmp/problem", "w");
  fprintf (fid, "{\"message\":%s,\"identifier\":%s,\"stack\":[%s]}", j (e.message), j (e.identifier), s(1:end-1));
  fclose (fid);
  __foct_tell__ ("error problem");
end
%%%% __foct_json__.m
## A value as JSON: text, numbers and lists of texts
function t = __foct_json__ (v)
  if (ischar (v))
    if (rows (v) > 1)
      t = __foct_json__ (cellstr (v));
      return;
    endif
    t = strrep (strrep (v(:)', "\\", "\\\\"), "\"", "\\\"");
    t = strrep (strrep (strrep (t, "\n", "\\n"), "\t", "\\t"), "\r", "\\r");
    t(t < 32 & t >= 0) = " ";
    t = ["\"" t "\""];
  elseif (iscell (v))
    t = "[";
    for k = 1:numel (v)
      t = [t __foct_json__(v{k}) ","];
    endfor
    if (numel (v)) t(end) = "]"; else t = "[]"; endif
  elseif (isempty (v))
    t = "null";
  elseif (isnumeric (v) || islogical (v))
    v = double (real (full (v(:)')));
    t = sprintf ("%.15g,", v);
    if (! all (isfinite (v)))
      t = strrep (strrep (strrep (t, "-Inf", "-1e999"), "Inf", "1e999"), "NaN", "null");
    endif
    t(end) = [];
    if (numel (v) > 1) t = ["[" t "]"]; endif
  else
    t = "null";
  endif
end
%%%% __foct_vars__.m
## The variables of the base workspace, for the page's list: name, size, class, a short view of the value
function __foct_vars__ ()
  fid = fopen ("/tmp/vars", "w");
  try
    evalin ("base", "__whos__ = whos ();");
    list = evalin ("base", "__whos__");
    evalin ("base", "clear __whos__");
    for v = list(:)'
      if (v.nesting.level != 1 || strncmp (v.name, "__", 2)) continue; endif
      s = "";
      if (prod (v.size) <= 40)
        try
          s = __foct_short__ (evalin ("base", v.name));
        catch
        end_try_catch
      endif
      s(s < 32 & s >= 0) = " ";
      fprintf (fid, "%s\t%s\t%s\t%s\n", v.name, sprintf ("%dx", v.size)(1:end-1), v.class, s);
    endfor
  catch
  end_try_catch
  fclose (fid);
  __foct_tell__ ("vars vars");
end
%%%% __foct_short__.m
function s = __foct_short__ (v)
  if (ischar (v) && rows (v) <= 1)
    s = ["\"" v "\""];
  elseif (is_function_handle (v))
    s = func2str (v);
  elseif ((isnumeric (v) || islogical (v)) && ndims (v) == 2)
    if (isempty (v))
      s = "[]";
    elseif (isscalar (v))
      s = num2str (v, 6);
    else
      s = mat2str (full (v), 4);
    endif
    if (numel (s) > 80) s = [s(1:77) "..."]; endif
  elseif (isstruct (v))
    s = strjoin (fieldnames (v)', ", ");
  else
    s = "";
  endif
end
%%%% __gnuplot_drawnow__.m
## Octave calls this to show a figure: it goes to the page as text (JSON) with the numbers of its curves as a file
function __gnuplot_drawnow__ (h, varargin)
  persistent turn = 0;
  if (nargin > 1) return; endif
  turn++;
  name = sprintf ("figure%d", turn);
  fid = fopen (["/tmp/" name], "w");
  t = __foct_object__ (h, fid);
  at = ftell (fid);
  fputs (fid, t);
  fprintf (fid, "%016d", at);
  fclose (fid);
  __foct_tell__ (["figure " name]);
end
%%%% __foct_object__.m
function t = __foct_object__ (h, fid)
  p = get (h);
  t = "";
  type = p.type;
  if (! strcmp (type, "figure") && strcmp (p.visible, "off") && ! strcmp (type, "axes"))
    return;
  endif
  small = {}; big = {}; kids = [];
  switch (type)
    case "figure"
      small = {"name", "numbertitle", "color", "position", "units"};
      if (! __octave_config_info__ ("build_features").FREETYPE) t = ",\"plain\":1"; endif      # texts have no sizes in Octave: the page lays out legends
      kids = allchild (h);
    case "axes"
      small = {"tag", "visible", "position", "units", "color", "box", "xlim", "ylim", "zlim", "xdir", "ydir", "zdir", "xscale", "yscale", "zscale", "xtick", "ytick", "ztick", ...
        "xticklabel", "yticklabel", "zticklabel", "xtickmode", "ytickmode", "ztickmode", "xticklabelmode", "yticklabelmode", "zticklabelmode", "xgrid", "ygrid", "zgrid", "xminorgrid", "yminorgrid", "zminorgrid", ...
        "xminortick", "yminortick", "zminortick", "xcolor", "ycolor", "zcolor", "xaxislocation", "yaxislocation", "tickdir", "ticklength", "layer", "view", "dataaspectratio", "dataaspectratiomode", ...
        "plotboxaspectratio", "plotboxaspectratiomode", "clim", "fontsize", "fontweight", "fontangle", "fontname", "linewidth", "gridlinestyle", "minorgridlinestyle", "gridcolor", "gridalpha", "ticklabelinterpreter", "xticklabelrotation", "location", "orientation", "numcolumns"};
      big = {"colormap"};
      if (strcmp (p.tag, "legend") && isappdata (h, "__axes_handle__"))
        t = sprintf (",\"of\":%.17g", getappdata (h, "__axes_handle__")(1));
      endif
      labels = [p.title, p.xlabel, p.ylabel, p.zlabel];
      kids = setdiff (allchild (h), labels, "stable");
      names = {"title", "xlabel", "ylabel", "zlabel"};
      for k = 1:4
        x = __foct_object__ (labels(k), fid);
        if (! isempty (x)) t = [t ",\"" names{k} "\":" x]; endif
      endfor
    case "line"
      small = {"color", "linestyle", "linewidth", "marker", "markersize", "markeredgecolor", "markerfacecolor", "clipping"};
      big = {"xdata", "ydata", "zdata"};
    case "text"
      small = {"string", "position", "units", "rotation", "color", "fontsize", "fontweight", "fontangle", "fontname", "horizontalalignment", "verticalalignment", "interpreter", "backgroundcolor", "edgecolor", "linewidth", "margin"};
    case "patch"
      small = {"facecolor", "edgecolor", "facealpha", "edgealpha", "linestyle", "linewidth", "marker", "markersize", "markeredgecolor", "markerfacecolor", "cdatamapping", "facelighting", "clipping"};
      big = {"faces", "vertices", "facevertexcdata"};
    case "surface"
      small = {"facecolor", "edgecolor", "facealpha", "edgealpha", "linestyle", "linewidth", "marker", "markersize", "markeredgecolor", "markerfacecolor", "cdatamapping", "meshstyle", "facelighting", "ambientstrength", "diffusestrength", "specularstrength", "specularexponent"};
      big = {"xdata", "ydata", "zdata", "cdata"};
    case "image"
      small = {"xdata", "ydata", "cdatamapping"};
      big = {"cdata", "alphadata"};
    case "scatter"
      small = {"marker", "linewidth", "markeredgecolor", "markerfacecolor", "markeredgealpha", "markerfacealpha"};
      big = {"xdata", "ydata", "zdata", "cdata", "sizedata"};
    case "light"
      small = {"position", "style", "color"};
    case {"hggroup", "hgtransform"}
      kids = allchild (h);
    case {"uicontrol", "uipanel", "uitable", "uibuttongroup"}
      small = {"position", "units"};
    otherwise
      return;
  endswitch
  for f = small
    if (isfield (p, f{1})) t = [t ",\"" f{1} "\":" __foct_json__(p.(f{1}))]; endif
  endfor
  for f = big
    if (isfield (p, f{1})) t = [t ",\"" f{1} "\":" numbers(p.(f{1}), fid)]; endif
  endfor
  if (! isempty (kids))
    parts = {};
    for k = kids(:)'(end:-1:1)
      x = __foct_object__ (k, fid);
      if (! isempty (x)) parts{end+1} = x; endif
    endfor
    t = [t ",\"children\":[" strjoin(parts, ",") "]"];
  endif
  t = [sprintf("{\"type\":\"%s\",\"h\":%.17g", type, h) t "}"];
end
function t = numbers (v, fid)
  if (isempty (v))
    t = "null";
    return;
  endif
  at = ftell (fid);
  is = class (v);
  if (strcmp (is, "uint8") || islogical (v))
    fwrite (fid, v, "uint8");
    fwrite (fid, zeros (1, mod (-numel (v), 8)), "uint8");
    kind = "u";
  else
    fwrite (fid, double (real (full (v))), "double");
    kind = "d";
  endif
  t = sprintf ("{\"at\":%d,\"size\":[%s],\"kind\":\"%s\",\"class\":\"%s\"}", at, sprintf ("%d,", size (v))(1:end-1), kind, is);
end
%%%% exit.m
function exit (code = 0, varargin)
  fflush (stdout);
  if (! isnumeric (code)) code = 0; endif
  __foct_tell__ (sprintf ("exit %d", code));
  while (true) endwhile                       # until the page has stopped this worker
end
%%%% quit.m
function quit (varargin)
  exit (varargin{:});
end
%%%% clc.m
function clc ()
  fflush (stdout);
  __foct_tell__ ("clear");
end
%%%% __foct_call__.m
## Hands numbers to the page's side ("word" and its arguments) and brings its numbers back
function v = __foct_call__ (word, numbers)
  fid = fopen ("/tmp/numbers", "w");
  fwrite (fid, numbers, "double");
  fclose (fid);
  __foct_tell__ (word);
  fid = fopen ("/tmp/numbers", "r");
  v = fread (fid, Inf, "double");
  fclose (fid);
end
%%%% __foct_fft__.m
function y = __foct_fft__ (who, x, n, dim, inverse)
  if (! (isnumeric (x) || islogical (x) || ischar (x)))
    error ("%s: invalid argument", who);
  endif
  sz = size (x);
  if (isempty (dim))
    dim = find (sz != 1, 1);
    if (isempty (dim)) dim = 2; endif
  elseif (! isscalar (dim) || dim < 1 || dim != fix (dim))
    error ("%s: DIM must be a valid dimension along which to perform FFT", who);
  endif
  sz(end+1:dim) = 1;
  if (isempty (n))
    n = sz(dim);
  elseif (! isscalar (n) || n < 0 || n != fix (n))
    error ("%s: number of points (N) must be greater than zero and integer", who);
  endif
  short = isa (x, "single");
  x = double (full (x));
  if (n != sz(dim))
    at = repmat ({":"}, 1, numel (sz));
    if (n < sz(dim))
      at{dim} = 1:n;
      x = x(at{:});
    else
      at{dim} = sz(dim)+1:n;
      x(at{:}) = 0;
    endif
    sz(dim) = n;
  endif
  if (isempty (x))
    y = zeros (sz);
    return;
  endif
  way = [dim, 1:dim-1, dim+1:numel(sz)];
  if (dim != 1) x = permute (x, way); endif
  v = __foct_call__ (sprintf ("fft %d %d %d", n, numel (x) / n, inverse), [real(x(:)); imag(x(:))]);
  k = numel (x);
  if (any (v(k+1:end)))
    y = reshape (complex (v(1:k), v(k+1:end)), size (x));
  else
    y = reshape (v(1:k), size (x));
  endif
  if (dim != 1) y = ipermute (y, way); endif
  if (short) y = single (y); endif
end
%%%% fft.m
## Y = fft (X), fft (X, N), fft (X, N, DIM)
##
## The discrete Fourier transform of a vector, or of every column of a matrix. With N, X is cut or filled
## with zeros to N values first. Y(1) is the sum; Y(k+1) belongs to k waves over the length of X.
## See also: ifft, fft2, fftshift, abs, angle

function y = fft (x, n = [], dim = [])
  if (nargin < 1) print_usage (); endif
  y = __foct_fft__ ("fft", x, n, dim, 0);
end
%%%% ifft.m
## X = ifft (Y), ifft (Y, N), ifft (Y, N, DIM)
##
## The inverse discrete Fourier transform: ifft (fft (X)) is X again.
## See also: fft, ifft2

function y = ifft (x, n = [], dim = [])
  if (nargin < 1) print_usage (); endif
  y = __foct_fft__ ("ifft", x, n, dim, 1);
end
%%%% fft2.m
## Y = fft2 (A), fft2 (A, M, N)
##
## The two-dimensional Fourier transform, for example of a picture.
## See also: ifft2, fft, fftshift

function y = fft2 (x, m = rows (x), n = columns (x))
  if (nargin < 1) print_usage (); endif
  y = fft (fft (x, m, 1), n, 2);
end
%%%% ifft2.m
## A = ifft2 (Y), ifft2 (Y, M, N)
##
## The inverse of fft2.

function y = ifft2 (x, m = rows (x), n = columns (x))
  if (nargin < 1) print_usage (); endif
  y = ifft (ifft (x, m, 1), n, 2);
end
%%%% fftn.m
## Y = fftn (A), fftn (A, SIZE)
##
## The Fourier transform along every dimension.

function y = fftn (x, sz = size (x))
  if (nargin < 1) print_usage (); endif
  y = x;
  for d = 1:numel (sz)
    y = fft (y, sz(d), d);
  endfor
end
%%%% ifftn.m
## A = ifftn (Y), ifftn (Y, SIZE)
##
## The inverse of fftn.

function y = ifftn (x, sz = size (x))
  if (nargin < 1) print_usage (); endif
  y = x;
  for d = 1:numel (sz)
    y = ifft (y, sz(d), d);
  endfor
end
%%%% delaunay.m
## TRI = delaunay (X, Y), delaunay (POINTS)
##
## Triangles between points in the plane: each row of TRI has the numbers of three points. No point lies
## in the circle around a triangle. Without an output it draws them.
## See also: triplot, trisurf, convhull, voronoi

function tri = delaunay (varargin)
  x = varargin; x(cellfun (@(c) ischar (c) || iscell (c), x)) = [];
  if (numel (x) == 1) x = {x{1}(:,1), x{1}(:,2:end)}; endif
  if (numel (x) > 2 || columns (x{2}) > 1 && ! isvector (x{2}) && ! size_equal (x{:}))
    error ("delaunay: this lab has it for points in the plane only");
  endif
  [a, b] = deal (double (x{1}(:)), double (x{2}(:)));
  if (numel (a) != numel (b)) error ("delaunay: X and Y must have the same number of points"); endif
  if (numel (a) < 3) error ("delaunay: three points or more are needed"); endif
  tri = reshape (__foct_call__ (sprintf ("delaunay %d", numel (a)), [a; b]), 3, [])' + 1;
  if (nargout == 0)
    x = a(tri(:,[1 2 3 1])'); y = b(tri(:,[1 2 3 1])');
    plot (x, y, "b");
    clear tri;
  endif
end
%%%% delaunayn.m
function tri = delaunayn (pts, varargin)
  if (columns (pts) != 2) error ("delaunayn: this lab has it for points in the plane only"); endif
  tri = delaunay (pts(:,1), pts(:,2));
end
%%%% convhull.m
## [H, AREA] = convhull (X, Y), convhull (POINTS)
##
## The numbers of the points around the convex hull, the first one again at the end.

function [H, V] = convhull (varargin)
  x = varargin; x(cellfun (@(c) ischar (c) || iscell (c), x)) = [];
  if (numel (x) == 1) x = {x{1}(:,1), x{1}(:,2)}; endif
  [a, b] = deal (double (x{1}(:)), double (x{2}(:)));
  [~, order] = sortrows ([a, b]);
  hull = [];
  for part = {order(:)', order(end:-1:1)'}
    s = [];
    for p = part{1}
      while (numel (s) > 1 && (a(s(end))-a(s(end-1)))*(b(p)-b(s(end-1))) - (b(s(end))-b(s(end-1)))*(a(p)-a(s(end-1))) <= 0)
        s(end) = [];
      endwhile
      s(end+1) = p;
    endfor
    hull = [hull s(1:end-1)];
  endfor
  H = [hull hull(1)]';
  V = polyarea (a(H), b(H));
  if (nargout == 0)
    plot (a(H), b(H), "r-", a, b, "b*");
    clear H;
  endif
end
%%%% voronoi.m
## voronoi (X, Y), [VX, VY] = voronoi (X, Y)
##
## Draws the Voronoi cells of points in the plane, or returns the ends of their edges.

function [vx, vy] = voronoi (x, y, varargin)
  x = double (x(:)); y = double (y(:)); n = numel (x);
  c = [mean(x), mean(y)]; far = 50 * max ([max(x)-min(x), max(y)-min(y), eps]);
  px = [x; c(1) + far * [-1; 1; 1; -1]]; py = [y; c(2) + far * [-1; -1; 1; 1]];      # so that every cell is closed
  t = delaunay (px, py);
  A = px(t); B = py(t);
  d = 2 * (A(:,1) .* (B(:,2) - B(:,3)) + A(:,2) .* (B(:,3) - B(:,1)) + A(:,3) .* (B(:,1) - B(:,2)));
  q = A.^2 + B.^2;
  ux = (q(:,1) .* (B(:,2) - B(:,3)) + q(:,2) .* (B(:,3) - B(:,1)) + q(:,3) .* (B(:,1) - B(:,2))) ./ d;
  uy = (q(:,1) .* (A(:,3) - A(:,2)) + q(:,2) .* (A(:,1) - A(:,3)) + q(:,3) .* (A(:,2) - A(:,1))) ./ d;
  e = [t(:,[1 2]); t(:,[2 3]); t(:,[3 1])]; owner = repmat ((1:rows (t))', 3, 1);
  own = min (e, [], 2) <= n; e = sort (e, 2)(own,:); owner = owner(own);
  [e, k] = sortrows (e); owner = owner(k);
  same = find (all (e(1:end-1,:) == e(2:end,:), 2));
  vx = ux([owner(same), owner(same+1)])'; vy = uy([owner(same), owner(same+1)])';
  if (nargout < 2)
    h = plot (vx, vy, "b-", x, y, "r+");
    s = 0.1 * [max(x)-min(x), max(y)-min(y)];
    axis ([min(x)-s(1), max(x)+s(1), min(y)-s(2), max(y)+s(2)]);
    if (nargout) vx = h; else clear vx; endif
  endif
end
%%%% glpk.m
## [XOPT, FMIN, ERRNUM, EXTRA] = glpk (C, A, B, LB, UB, CTYPE, VARTYPE, SENSE)
##
## Linear programming: the smallest (SENSE 1) or largest (SENSE -1) C'*X for which A*X and B are related as
## CTYPE says ("U": <=, "S": =, "L": >=, "F": not at all) and LB <= X <= UB. VARTYPE: "C" any number, "I" whole
## numbers. EXTRA.status is 5 for the best solution, 6 if there is no limit, 110 if there is no solution.
## See also: linprog

function [xopt, fmin, errnum, extra] = glpk (c, A, b, lb = [], ub = [], ctype = "", vartype = "", sense = 1, param = struct ())
  if (nargin < 3) print_usage (); endif
  c = c(:); n = numel (c); m = rows (A); b = b(:);
  if (isempty (c) || columns (A) != n) error ("glpk: C must be a vector with as many values as A has columns"); endif
  if (numel (b) != m) error ("glpk: B must have as many values as A has rows"); endif
  if (isempty (lb)) lb = zeros (n, 1); endif
  if (isempty (ub)) ub = Inf (n, 1); endif
  if (isempty (ctype)) ctype = repmat ("U", 1, m); endif
  if (isempty (vartype)) vartype = repmat ("C", 1, n); endif
  if (isempty (sense)) sense = 1; endif
  sense = sign (sense); full_A = full (A);
  if (any (ctype(:) == "D")) error ("glpk: a constraint with two bounds must be written as two constraints here"); endif
  types = double (ctype(:));
  v = __foct_call__ (sprintf ("glpk %d %d", m, n), [sense * double(c); full_A(:); double(b); types; double(lb(:)); double(ub(:)); double(vartype(:) == "I")]);
  errnum = 0;
  extra = struct ("lambda", v(3+n:2+n+m) * sense, "redcosts", v(3+n+m:end) * sense, "time", 0, "status", v(1));
  if (v(1) == 5)
    xopt = v(3:2+n); fmin = c' * xopt;
  else
    xopt = NA (n, 1); fmin = NA;
  endif
end
%%%% print.m
## print ("figure.png"), print -dpng figure.png, print (H, "figure.jpg", "-r300")
##
## Saves the current figure (or figure H) as a picture among the files of the program: PNG or JPEG.
## -r sets the resolution in dots per inch.
## See also: saveas, figure

## Saves the figure as a picture among the files of the program
function rgb = print (varargin)
  h = get (0, "currentfigure"); name = ""; dpi = 150; ext = "";
  for k = 1:nargin
    a = varargin{k};
    if (! ischar (a))
      if (isfigure (a)) h = a; endif
    elseif (strncmp (a, "-r", 2))
      dpi = str2double (a(3:end)); if (! (dpi > 0)) dpi = 150; endif
    elseif (strncmp (a, "-f", 2) && ! isnan (str2double (a(3:end))))
      h = str2double (a(3:end));
    elseif (strncmp (a, "-d", 2))
      ext = regexprep (a(3:end), "(c|2|c2)$", ""); if (strcmp (ext, "jpeg")) ext = "jpg"; endif
    elseif (! isempty (a) && a(1) != "-")
      name = a;
    endif
  endfor
  if (isempty (h) || ! isfigure (h)) error ("print: no figure to print"); endif
  if (isempty (name)) error ("print: there is no printer in this lab; give a file name, such as print (\"figure.png\")"); endif
  [~, stem, e] = fileparts (name);
  if (isempty (e) && any (strcmp (ext, {"png", "jpg"}))) name = [name "." ext]; e = ["." ext]; endif
  if (! any (strcmpi (e, {".png", ".jpg", ".jpeg"})))
    if (isempty (e)) name = [name ".png"]; else name = [name(1:end-numel (e)) ".png"]; endif
    printf ("Figures are saved as pictures here: %s\n", name);
  endif
  set (h, "color", get (h, "color"));                       # so that it is drawn once more
  drawnow ();
  __foct_tell__ (sprintf ("print %d %g %s", h, dpi, name));
end
%%%% help.m
## help NAME
##
## Shows what a function does.

function varargout = help (name = "")
  if (isempty (name))
    puts ("help NAME shows what a function does, for example: help plot\nThe Examples in the ... menu show whole programs.\n");
    return;
  endif
  [text, format] = get_help_text (name);
  if (nargout)
    varargout{1} = text;
    return;
  endif
  switch (lower (format))
    case "not found"
      error ("help: '%s' not found", name);
    case "not documented"
      printf ("'%s' has no help text.\n", name);
    otherwise
      fflush (stdout);
      fid = fopen ("/tmp/help", "w"); fputs (fid, text); fclose (fid);
      __foct_tell__ (["help " format]);
  endswitch
end
%%%% doc.m
function doc (name = "")
  help (name);
end
%%%% pause.m
## pause, pause (SECONDS)
##
## Shows the figures as they are and waits: for the Enter key, or for some seconds.

function pause (n)
  if (! isempty (get (0, "children"))) drawnow (); endif
  fflush (stdout);
  if (nargin == 0 || isinf (n))
    input ("(press Enter to go on) ", "s");
  elseif (n > 0)
    __foct_tell__ (sprintf ("sleep %g", n));
    fid = fopen ("/dev/foct", "r"); fread (fid, 1); fclose (fid);
  endif
end
%%%% sound.m
## sound (Y, FS)
##
## Plays the samples Y (between -1 and 1, two columns for stereo) with FS samples per second.
## See also: soundsc, audioread, audiowrite

function sound (y, fs = 8000, nbits)
  if (nargin < 1) print_usage (); endif
  if (isvector (y)) y = y(:); endif
  if (rows (y) == 2 && columns (y) > 2) y = y'; endif
  y = max (-1, min (1, double (y)));
  __foct_call__ (sprintf ("sound %d %d %g", rows (y), columns (y), fs), y(:));
end
%%%% soundsc.m
## soundsc (Y, FS)
##
## Plays Y as loud as possible without distortion.
## See also: sound

function soundsc (y, fs = 8000, varargin)
  y = double (y); lo = min (y(:)); hi = max (y(:));
  if (hi > lo) y = 2 * (y - lo) / (hi - lo) - 1; endif
  sound (y, fs);
end
%%%% beep.m
function beep ()
  sound (0.4 * sin (2 * pi * 880 * (0:0.15*8000) / 8000), 8000);
end
%%%% audioread.m
## [Y, FS] = audioread ("file.wav"), audioread ("file.wav", [FIRST LAST])
##
## Reads a WAV file: the samples Y between -1 and 1, a column for each channel, and the sampling frequency.
## See also: audiowrite, audioinfo, sound

function [y, fs] = audioread (name, range = [], type = "double")
  if (ischar (range)) type = range; range = []; endif
  [head, data, fmt] = __foct_wav__ (name);
  fs = head(3); ch = head(2); bits = head(5);
  switch (bits)
    case 8,  y = (double (data) - 128) / 128;
    case 16, y = double (typecast (data(1:2*floor (end/2)), "int16")) / 32768;
    case 24, d = reshape (double (data(1:3*floor (end/3))), 3, []); y = d(1,:) + 256 * d(2,:) + 65536 * d(3,:); y(y >= 2^23) -= 2^24; y /= 2^23;
    case 32, if (fmt == 3) y = double (typecast (data(1:4*floor (end/4)), "single")); else y = double (typecast (data(1:4*floor (end/4)), "int32")) / 2^31; endif
    otherwise, error ("audioread: %d bits are not supported", bits);
  endswitch
  y = reshape (y(1:ch*floor (numel (y)/ch)), ch, [])';
  if (! isempty (range)) y = y(max (1, range(1)):min (rows (y), range(2)), :); endif
end
%%%% audioinfo.m
function info = audioinfo (name)
  [head, data] = __foct_wav__ (name);
  n = numel (data) / (head(2) * head(5) / 8);
  info = struct ("Filename", name, "CompressionMethod", "Uncompressed", "NumChannels", head(2), "SampleRate", head(3), "TotalSamples", n, "Duration", n / head(3), "BitsPerSample", head(5));
end
%%%% __foct_wav__.m
function [head, data, fmt] = __foct_wav__ (name)
  fid = fopen (name, "r");
  if (fid < 0) error ("audioread: %s was not found among the files", name); endif
  b = fread (fid, Inf, "uint8=>uint8")'; fclose (fid);
  if (numel (b) < 12 || ! strcmp (char (b(1:4)), "RIFF") || ! strcmp (char (b(9:12)), "WAVE"))
    error ("audioread: %s is not a WAV file; this lab reads .wav only", name);
  endif
  at = 13; head = []; data = [];
  while (at + 7 <= numel (b))
    id = char (b(at:at+3)); len = double (typecast (b(at+4:at+7), "uint32")); part = b(at+8:min (numel (b), at+7+len));
    if (strcmp (id, "fmt "))
      u = @(k) double (typecast (part(k:k+1), "uint16"));
      head = [u(1), u(3), double(typecast (part(5:8), "uint32")), u(13), u(15)]; fmt = head(1);
      if (fmt == 65534 && numel (part) >= 26) fmt = u(25); endif
    elseif (strcmp (id, "data"))
      data = part;
      break;
    endif
    at += 8 + len + mod (len, 2);
  endwhile
  if (isempty (head) || ! any (fmt == [1 3])) error ("audioread: %s has a compressed format", name); endif
end
%%%% audiowrite.m
## audiowrite ("file.wav", Y, FS)
##
## Writes samples between -1 and 1 as a WAV file with 16 bits.
## See also: audioread

function audiowrite (name, y, fs, varargin)
  if (nargin < 3) print_usage (); endif
  if (isvector (y)) y = y(:); endif
  if (isa (y, "int16")) y = double (y) / 32768; endif
  ch = columns (y); d = int16 (round (max (-1, min (1, double (y))) * 32767))'; n = 2 * numel (d);
  fid = fopen (name, "w");
  if (fid < 0) error ("audiowrite: cannot write %s", name); endif
  fwrite (fid, "RIFF"); fwrite (fid, 36 + n, "uint32"); fwrite (fid, "WAVEfmt "); fwrite (fid, 16, "uint32");
  fwrite (fid, [1 ch], "uint16"); fwrite (fid, [fs, fs * ch * 2], "uint32"); fwrite (fid, [ch * 2, 16], "uint16");
  fwrite (fid, "data"); fwrite (fid, n, "uint32"); fwrite (fid, d, "int16"); fclose (fid);
end
%%%% wavread.m
function [y, fs] = wavread (varargin)
  [y, fs] = audioread (varargin{:});
end
%%%% wavwrite.m
function wavwrite (y, fs, name, varargin)
  audiowrite (varargin{:}, name, y, fs);
end
%%%% msgbox.m
## msgbox (TEXT, TITLE)
##
## Prints a message (there are no windows for it here).

function h = msgbox (msg, title = "Message", varargin)
  if (iscell (msg)) msg = strjoin (msg(:)', "\n"); endif
  printf ("[%s] %s\n", title, msg);
  if (nargout) h = []; endif
end
%%%% errordlg.m
function h = errordlg (msg = "This is the default error.", title = "Error", varargin)
  msgbox (msg, title); if (nargout) h = []; endif
end
%%%% warndlg.m
function h = warndlg (msg = "This is the default warning.", title = "Warning", varargin)
  msgbox (msg, title); if (nargout) h = []; endif
end
%%%% helpdlg.m
function h = helpdlg (msg = "This is the default help.", title = "Help", varargin)
  msgbox (msg, title); if (nargout) h = []; endif
end
%%%% inputdlg.m
## ANSWER = inputdlg (PROMPTS, TITLE, LINES, DEFAULTS)
##
## Asks for texts, here in the command window. ANSWER is a cell array of texts.

function answer = inputdlg (prompt, title = "", lines = 1, defaults = {}, varargin)
  if (ischar (prompt)) prompt = {prompt}; endif
  if (! isempty (title)) printf ("[%s]\n", title); endif
  answer = cell (numel (prompt), 1);
  for k = 1:numel (prompt)
    d = ""; if (k <= numel (defaults)) d = defaults{k}; endif
    if (isempty (d)) s = ""; else s = sprintf (" (%s)", d); endif
    t = input (sprintf ("%s%s ", prompt{k}, s), "s");
    if (isempty (t)) t = d; endif
    answer{k} = t;
  endfor
end
%%%% questdlg.m
function answer = questdlg (msg, title = "Question", varargin)
  if (iscell (msg)) msg = strjoin (msg(:)', "\n"); endif
  options = varargin; standard = "Yes";
  if (isempty (options)) options = {"Yes", "No", "Cancel"}; else standard = options{end}; if (numel (options) > 1) options(end) = []; endif; endif
  t = strtrim (input (sprintf ("[%s] %s (%s) ", title, msg, strjoin (options, " / ")), "s"));
  k = find (strncmpi (t, options, max (1, numel (t))), 1);
  if (isempty (t) || isempty (k)) answer = standard; else answer = options{k}; endif
end
%%%% uigetfile.m
function [name, folder, index] = uigetfile (varargin)
  d = dir ("/work"); d = {d(! [d.isdir]).name};
  if (isempty (d))
    error ("uigetfile: open a file in the lab first (Open, or drag it into the editor)");
  endif
  printf ("Files: %s\n", strjoin (d, ", "));
  name = strtrim (input ("Name of the file: ", "s"));
  if (isempty (name)) name = 0; folder = 0; index = 0; else folder = "/work/"; index = 1; endif
end
%%%% uiputfile.m
function [name, folder, index] = uiputfile (varargin)
  name = strtrim (input ("Save as: ", "s")); folder = "/work/"; index = 1;
  if (isempty (name)) name = 0; folder = 0; index = 0; endif
end
%%%% system.m
function [status, text] = system (command, varargin)
  if (any (strcmpi (strtrim (command), {"cls", "clear"})))
    clc (); status = 0; text = "";
  else
    error ("system: programs of the computer cannot run here: Octave works inside the browser");
  endif
end
%%%% dos.m
function varargout = dos (varargin)
  [varargout{1:nargout}] = system (varargin{:});
end
%%%% unix.m
function varargout = unix (varargin)
  [varargout{1:nargout}] = system (varargin{:});
end
%%%% eigs.m
## D = eigs (A), eigs (A, K), eigs (A, K, SIGMA), [V, D] = eigs (...)
##
## K eigenvalues (6 without K): the largest in size, or those that SIGMA asks for ("sm", "la", "sa", a number ...).
## See also: eig

## (ARPACK is not in this Octave: from all eigenvalues, which is fast enough for the matrices of a lab)
function varargout = eigs (A, varargin)
  if (is_function_handle (A) || ischar (A)) error ("eigs: here A must be a matrix"); endif
  A = full (A); B = []; n = rows (A);
  if (! isempty (varargin) && ! isscalar (varargin{1}) && size_equal (varargin{1}, A) && ! ischar (varargin{1})) B = full (varargin{1}); varargin(1) = []; endif
  k = min (n, 6); which = "lm";
  if (numel (varargin) >= 1) k = min (n, varargin{1}); endif
  if (numel (varargin) >= 2) which = varargin{2}; endif
  if (isempty (B)) [V, D] = eig (A); else [V, D] = eig (A, B); endif
  d = diag (D);
  if (! ischar (which))
    [~, at] = sort (abs (d - which));
  else
    switch (lower (which))
      case {"lm", "largestabs"}, [~, at] = sort (abs (d), "descend");
      case {"sm", "smallestabs"}, [~, at] = sort (abs (d));
      case {"la", "lr", "largestreal"}, [~, at] = sort (real (d), "descend");
      case {"sa", "sr", "smallestreal"}, [~, at] = sort (real (d));
      case "li", [~, at] = sort (abs (imag (d)), "descend");
      case "si", [~, at] = sort (abs (imag (d)));
      otherwise, error ("eigs: unrecognized value for SIGMA: %s", which);
    endswitch
  endif
  at = at(1:k);
  if (nargout < 2)
    varargout = {d(at)};
  else
    varargout = {V(:,at), diag(d(at)), 0};
  endif
end
%%%% ode15s.m
## (SUNDIALS is not in this Octave: the other method for stiff equations)
function varargout = ode15s (varargin)
  [varargout{1:max (nargout, nargout == 0)}] = ode23s (varargin{:});
end
%%%% small/drawnow.m
## Only in the small version: its toolkit can tell that figures changed, but not call __gnuplot_drawnow__ itself
function drawnow (varargin)
  builtin ("drawnow");
  if (__foct_call__ ("redrawn", 0) > 0)
    for h = get (0, "children")(:)'
      if (strcmp (get (h, "visible"), "on")) __gnuplot_drawnow__ (h); endif
    endfor
  endif
end
%%%% small/median.m
## (the one of Octave 7.2 refuses empty data, which the legend of a bar chart has)
function m = median (x, varargin)
  if (! (isnumeric (x) || islogical (x))) error ("median: X must be either numeric or logical"); endif
  skip = false; dim = [];
  for a = varargin
    if (ischar (a{1})) skip = skip || any (strcmpi (a{1}, {"omitnan", "omitmissing"})); else dim = a{1}; endif
  endfor
  if (isempty (x))
    m = NaN;
    return;
  endif
  if (isempty (dim)) dim = find (size (x) > 1, 1); if (isempty (dim)) dim = 1; endif; endif
  if (skip && isvector (x)) x = x(! isnan (x)); if (isempty (x)) m = NaN; return; endif; endif
  is = class (x);
  if (islogical (x)) x = double (x); is = "double"; endif
  bad = any (isnan (x), dim);
  x = sort (x, dim); n = size (x, dim); a = b = repmat ({":"}, 1, ndims (x));
  a{dim} = floor ((n + 1) / 2); b{dim} = floor (n / 2) + 1;
  m = cast ((double (x(a{:})) + double (x(b{:}))) / 2, is);
  if (any (bad(:))) m(bad) = NaN; endif
end
%%%% pkg.m
## The packages (toolboxes) of the lab: /tmp/packages has a line for each, "name TAB version TAB needs TAB title"
function varargout = pkg (action = "list", varargin)
  persistent list = {}; persistent loaded = {};
  if (isempty (list))
    list = cellfun (@(l) ostrsplit (l, "\t"), strsplit (strtrim (fileread ("/tmp/packages")), "\n"), "UniformOutput", false);
  endif
  names = cellfun (@(p) p{1}, list, "UniformOutput", false);
  wanted = varargin(! strncmp (varargin, "-", 1));
  switch (action)
    case "load"
      if (isempty (wanted)) error ("pkg: load: give the name of a package, such as: pkg load signal"); endif
      for w = wanted
        k = find (strcmp (w{1}, names), 1);
        if (isempty (k)) error ("pkg: the package '%s' is not in this lab. There are: %s", w{1}, strjoin (names, ", ")); endif
        if (any (strcmp (w{1}, loaded))) continue; endif
        loaded{end+1} = w{1};
        for need = strsplit (list{k}{3}, " ")
          if (! isempty (need{1})) pkg ("load", need{1}); endif
        endfor
        __foct_tell__ (["pkg " w{1}]);
        addpath (strsplit (strtrim (fileread ("/tmp/folders")), "\n"){:});
      endfor
    case "unload"
      for w = wanted
        k = strcmp (w{1}, loaded);
        if (! any (k)) error ("pkg: unload: '%s' is not loaded", w{1}); endif
        loaded(k) = [];
        p = ostrsplit (path (), pathsep ());
        p = p(strncmp (p, ["/packages/" w{1} "/"], 11 + numel (w{1})) | strcmp (p, ["/lab/pkg/" w{1}]) | strcmp (p, ["/packages/" w{1}]));
        rmpath (p{:});
      endfor
    case "list"
      if (nargout)
        varargout{1} = cellfun (@(p) struct ("name", p{1}, "version", p{2}, "date", "2025-01-01", "title", p{4}, "description", p{4}, "dir", ["/packages/" p{1}], "loaded", any (strcmp (p{1}, loaded))), list, "UniformOutput", false);
        return;
      endif
      printf ("Package             | Version | What it is for\n--------------------+---------+---------------\n");
      for p = list
        s = p{1}{1}; if (any (strcmp (s, loaded))) s = [s " *"]; endif
        printf ("%-19s | %-7s | %s\n", s, p{1}{2}, p{1}{4}(1:min (end, 90)));
      endfor
      printf ("\n(* = loaded)  pkg load NAME loads one; a program that uses its functions loads it by itself.\n");
    case "describe"
      for w = wanted
        k = find (strcmp (w{1}, names), 1);
        if (isempty (k)) error ("pkg: the package '%s' is not in this lab", w{1}); endif
        printf ("%s %s: %s\n", list{k}{[1 2 4]});
      endfor
    case {"install", "update", "uninstall", "build", "rebuild"}
      have = wanted(ismember (regexprep (wanted, "[-_]?\\d.*$", ""), names));
      if (! isempty (have) && strcmp (action, "install"))
        printf ("'%s' is in this lab already: pkg load %s\n", have{1}, have{1});
      else
        error ("pkg: packages cannot be installed here. There are: %s", strjoin (names, ", "));
      endif
    otherwise
      error ("pkg: invalid action '%s'", action);
  endswitch
end
%%%% __makeinfo__.m
## Help texts (Texinfo) as plain text, without the program makeinfo
function [text, status] = __makeinfo__ (text, varargin)
  fid = fopen ("/tmp/help", "w"); fputs (fid, text); fclose (fid);
  __foct_tell__ ("texinfo");
  text = fileread ("/tmp/help"); status = 0;
end
