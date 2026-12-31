// Example programs of the Octave lab: title -> program (they are written in MATLAB's style, and run there too)
export const EXAMPLES = {
  "Matrices: the basics": `% Matrices and vectors: no loops needed
A = [2 1 -1; -3 -1 2; -2 1 2]
v = 1:5
B = A';                          % transposed

disp('A * B ='), disp(A * B)     % matrix product
disp('A .* B ='), disp(A .* B)   % element by element

A(2, 3)                          % row 2, column 3
A(:, 1)'                         % the whole first column
fprintf('Determinant %g, rank %d\\n', det(A), rank(A));
fprintf('Sum of all elements: %g\\n', sum(A(:)));
`,

  "Input, if and loops: a multiplication table": `% Asks for a number and prints its table
n = input('A number from 1 to 20: ');

if n < 1 || n > 20
  disp('That is outside 1 to 20: 7 is used.');
  n = 7;
end

for k = 1:10
  fprintf('%3d x %2d = %4d\\n', n, k, n * k);
end

if mod(n, 2) == 0
  fprintf('%d is even.\\n', n);
else
  fprintf('%d is odd.\\n', n);
end
`,

  "Functions: grades of a class": `% A script may have its functions at the end, as in MATLAB
marks = [78 45 91 62 33 85];

[average, best] = summary(marks);
fprintf('Average %.1f, best %d\\n\\n', average, best);

for k = 1:length(marks)
  fprintf('Student %d: %3d  %s\\n', k, marks(k), grade(marks(k)));
end

function [m, top] = summary(x)
  m = mean(x);
  top = max(x);
end

function g = grade(x)
  if x >= 80
    g = 'A';
  elseif x >= 60
    g = 'B';
  elseif x >= 40
    g = 'C';
  else
    g = 'F';
  end
end
`,

  "Plots: curves, colours and a legend": `x = linspace(0, 2*pi, 200);

plot(x, sin(x), 'b-', 'linewidth', 2);
hold on;
plot(x, cos(x), 'r--', 'linewidth', 2);
plot(x, sin(x) .* cos(x), 'k:', 'linewidth', 2);
hold off;

title('Three curves');
xlabel('x in radians');
ylabel('y');
legend('sin x', 'cos x', 'sin x cos x', 'location', 'southwest');
grid on;
axis([0 2*pi -1.2 1.2]);

% Save picture (above the figure) or this line keeps it as a file:
print('-dpng', 'curves.png');
`,

  "Plots: several in one window": `months = {'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'};
rain = [12 25 60 140 240 310];
marks = 60 + 12 * randn(1, 500);

subplot(2, 2, 1);
bar(rain);
set(gca, 'xticklabel', months);
title('Rain in mm');

subplot(2, 2, 2);
pie([40 25 20 15], {'CSE', 'ECE', 'ME', 'CE'});
title('Students');

subplot(2, 2, 3);
hist(marks, 20);
title('Marks of 500 students');

subplot(2, 2, 4);
stem(0:12, 0.8 .^ (0:12), 'filled');
title('x[n] = 0.8^n');
`,

  "Plots: surfaces in 3D": `% Turn it with the mouse, zoom with the wheel
[X, Y] = meshgrid(-3:0.15:3);
Z = X .* exp(-X.^2 - Y.^2);

figure;
surf(X, Y, Z);
title('z = x e^{-x^2 - y^2}');
xlabel('x'); ylabel('y'); zlabel('z');
colorbar;

figure;
contourf(X, Y, Z, 15);
title('The same from above');
axis equal tight;
`,

  "Linear equations: three ways": `% 2x +  y -  z =   8
%-3x -  y + 2z = -11
%-2x +  y + 2z =  -3
A = [2 1 -1; -3 -1 2; -2 1 2];
b = [8; -11; -3];

x1 = A \\ b                       % the usual way
x2 = inv(A) * b;                 % slower and less exact

% Gauss elimination by hand, with pivoting
M = [A b];
n = 3;
for k = 1:n-1
  [~, p] = max(abs(M(k:n, k)));
  p = p + k - 1;
  M([k p], :) = M([p k], :);     % swap two rows
  for i = k+1:n
    M(i, :) = M(i, :) - M(i, k) / M(k, k) * M(k, :);
  end
end
M

x3 = zeros(n, 1);
for i = n:-1:1
  x3(i) = (M(i, end) - M(i, i+1:n) * x3(i+1:n)) / M(i, i);
end
fprintf('Largest difference: %g\\n', max(abs([x1 - x2; x1 - x3])));
`,

  "Numerical methods: roots of equations": `% x^3 - 2x - 5 = 0 with bisection, Newton-Raphson and the secant method
f = @(x) x.^3 - 2*x - 5;
df = @(x) 3*x.^2 - 2;

fprintf('Bisection\\n');
a = 2; b = 3;
for k = 1:50
  c = (a + b) / 2;
  if f(a) * f(c) <= 0, b = c; else, a = c; end
  if b - a < 1e-8, break, end
end
fprintf('  %.8f after %d steps\\n', c, k);

fprintf('Newton-Raphson\\n');
x = 2;
for k = 1:50
  step = f(x) / df(x);
  x = x - step;
  fprintf('  step %d: %.10f\\n', k, x);
  if abs(step) < 1e-10, break, end
end

fprintf('Secant method\\n');
x0 = 2; x1 = 3; k = 0;
while abs(x1 - x0) > 1e-10
  x2 = x1 - f(x1) * (x1 - x0) / (f(x1) - f(x0));
  x0 = x1; x1 = x2; k = k + 1;
end
fprintf('  %.8f after %d steps\\n', x1, k);

fprintf('Built in: fzero %.8f\\n', fzero(f, [2 3]));
fplot(f, [0 3]); grid on; hold on;
plot(x, 0, 'ro'); title('x^3 - 2x - 5');
`,

  "Numerical methods: integration": `% The integral of e^(-x^2) from 0 to 1
f = @(x) exp(-x.^2);
a = 0; b = 1; n = 10;
h = (b - a) / n;
x = a:h:b;
y = f(x);

trapezoid = h * (sum(y) - (y(1) + y(end)) / 2);
simpson = h / 3 * (y(1) + 4 * sum(y(2:2:end-1)) + 2 * sum(y(3:2:end-2)) + y(end));
exact = sqrt(pi) / 2 * erf(1);

fprintf('Trapezoidal rule: %.8f  error %.1e\\n', trapezoid, abs(trapezoid - exact));
fprintf('Simpson''s rule:   %.8f  error %.1e\\n', simpson, abs(simpson - exact));
fprintf('Built in, quad:   %.8f  error %.1e\\n', quad(f, a, b), abs(quad(f, a, b) - exact));

area(x, y); hold on;
plot(x, y, 'ko-'); title('Ten strips');
`,

  "Numerical methods: interpolation and curve fitting": `x = [0 1 2 3 4 5 6];
y = [0 0.9 2.1 2.8 4.2 5.1 5.8];
xx = linspace(0, 6, 200);

p1 = polyfit(x, y, 1);
p3 = polyfit(x, y, 3);
fprintf('Best line: y = %.4f x + %.4f\\n', p1(1), p1(2));
fprintf('Between the points, at 2.5: linear %.4f, spline %.4f\\n', interp1(x, y, 2.5), spline(x, y, 2.5));

plot(x, y, 'ko', 'markerfacecolor', 'k');
hold on;
plot(xx, polyval(p1, xx), 'b-', xx, polyval(p3, xx), 'r--', xx, spline(x, y, xx), 'g:');
legend('measured', 'line', 'degree 3', 'spline', 'location', 'northwest');
grid on;
`,

  "Differential equations: a pendulum": `% theta'' = -(g/L) sin(theta) - c theta'
g = 9.81; L = 1; c = 0.25;
f = @(t, y) [y(2); -g/L * sin(y(1)) - c * y(2)];

[t, y] = ode45(f, [0 20], [pi/3; 0]);
fprintf('ode45 returned %d points.\\n', length(t));

subplot(2, 1, 1);
plot(t, y(:, 1) * 180 / pi);
xlabel('time in s'); ylabel('angle in degrees'); grid on;
title('Damped pendulum');

subplot(2, 1, 2);
plot(y(:, 1), y(:, 2));
xlabel('angle'); ylabel('speed'); grid on;
title('Phase plane');
`,

  "Signals: Fourier transform of a noisy signal": `fs = 1000;                       % samples per second
t = 0:1/fs:1-1/fs;
x = sin(2*pi*50*t) + 0.6 * sin(2*pi*120*t) + randn(size(t));

X = fft(x);
n = length(x);
f = (0:n/2) * fs / n;
P = 2 * abs(X(1:n/2+1)) / n;     % one side of the spectrum

subplot(2, 1, 1);
plot(t(1:200), x(1:200));
title('Two tones in noise'); xlabel('t in s');

subplot(2, 1, 2);
plot(f, P);
title('Its spectrum'); xlabel('f in Hz'); grid on;

[~, order] = sort(P, 'descend');
fprintf('Strongest frequencies: %g Hz and %g Hz\\n', sort(f(order(1:2))));
`,

  "Signals: a digital filter that you can hear": `% Two notes; a low-pass filter takes the high one away (package signal)
pkg load signal
fs = 8000;
t = 0:1/fs:1;
x = 0.4 * sin(2*pi*440*t) + 0.4 * sin(2*pi*2500*t);

[b, a] = butter(4, 1000 / (fs/2));       % order 4, 1000 Hz
y = filter(b, a, x);

[h, w] = freqz(b, a, 512);
subplot(2, 1, 1);
plot(w / pi * fs / 2, 20 * log10(abs(h)));
title('Butterworth low-pass filter'); xlabel('f in Hz'); ylabel('dB');
axis([0 4000 -80 5]); grid on;

subplot(2, 1, 2);
k = 1:120;
plot(t(k), x(k), 'r', t(k), y(k), 'b');
legend('before', 'after'); xlabel('t in s');

sound([x, zeros(1, 2000), y], fs);       % first both notes, then one
audiowrite('filtered.wav', y, fs);
`,

  "Signals: convolution step by step": `x = [1 2 3 2 1];
h = [1 1 1] / 3;                 % an average over three values
y = conv(x, h);

% the same with two loops
z = zeros(1, length(x) + length(h) - 1);
for n = 1:length(z)
  for k = max(1, n - length(h) + 1):min(n, length(x))
    z(n) = z(n) + x(k) * h(n - k + 1);
  end
end
fprintf('Difference to conv: %g\\n', max(abs(y - z)));

subplot(3, 1, 1); stem(0:4, x, 'filled'); title('x[n]'); axis([-1 7 0 3.5]);
subplot(3, 1, 2); stem(0:2, h, 'filled'); title('h[n]'); axis([-1 7 0 1]);
subplot(3, 1, 3); stem(0:6, y, 'filled'); title('y[n] = x[n] * h[n]'); axis([-1 7 0 3.5]);
`,

  "Control: step response, Bode plot and margins": `% A plant with a PI controller (package control)
pkg load control
s = tf('s');
G = 10 / (s * (s + 2) * (s + 5));
C = 1.2 * (s + 0.3) / s;

open_loop = C * G;
closed = feedback(open_loop, 1);
disp('Poles of the closed loop:'), disp(pole(closed))

figure; step(closed); grid on;
figure; margin(open_loop);
figure; rlocus(G);

[gm, pm] = margin(open_loop);
fprintf('Gain margin %.1f dB, phase margin %.1f degrees\\n', 20*log10(gm), pm);
`,

  "Images: edges, histogram and noise": `% A drawn test picture; with Open you can use your own: A = imread('photo.jpg');
pkg load image
[X, Y] = meshgrid(1:200);
A = 60 + 100 * (sqrt((X-70).^2 + (Y-80).^2) < 45) + 70 * (X > 120 & Y > 110 & X < 180 & Y < 170);
A = uint8(A + 5 * randn(size(A)));

noisy = imnoise(A, 'salt & pepper', 0.05);
clean = medfilt2(noisy, [3 3]);
edges = edge(clean, 'canny');

subplot(2, 2, 1); imshow(noisy); title('Salt and pepper noise');
subplot(2, 2, 2); imshow(clean); title('Median filter');
subplot(2, 2, 3); imshow(edges); title('Edges (Canny)');
subplot(2, 2, 4); imhist(clean); title('Histogram');

bw = clean > graythresh(clean) * 255;
[labels, count] = bwlabel(bw);
s = regionprops(labels, 'Area', 'Centroid');
for k = 1:count
  fprintf('Object %d: %d pixels, centre (%.0f, %.0f)\\n', k, s(k).Area, s(k).Centroid);
end
`,

  "Symbolic mathematics: calculus": `% The package symbolic: letters instead of numbers. The first run takes some seconds.
syms x t s
f = x^2 * exp(-x)

derivative = diff(f, x)
integral = int(f, x)
area = int(f, x, 0, inf)

limit(sin(x) / x, x, 0)
taylor(cos(x), x, 0, 'order', 8)
solve(x^2 - 5*x + 6 == 0, x)
laplace(exp(-2*t) * cos(3*t), t, s)
`,

  "Statistics: samples and a test": `% Two groups of students and a t-test (package statistics)
pkg load statistics
a = [72 65 80 75 68 77 71 79];
b = [64 70 62 66 73 60 65 69];

fprintf('Group A: mean %.2f, standard deviation %.2f\\n', mean(a), std(a));
fprintf('Group B: mean %.2f, standard deviation %.2f\\n', mean(b), std(b));
fprintf('Correlation of the lists: %.3f\\n', corr(a', b'));

[h, p] = ttest2(a, b);
fprintf('t-test: p = %.4f\\n', p);
if h
  disp('The means differ (level 5 %).');
else
  disp('No significant difference (level 5 %).');
end

boxplot({a, b});
title('Marks of two groups');
`,

  "Linear programming: the best production plan": `% Maximise 10 x1 + 6 x2 + 4 x3
% with x1 + x2 + x3 <= 100, 10 x1 + 4 x2 + 5 x3 <= 600, 2 x1 + 2 x2 + 6 x3 <= 300
c = [10; 6; 4];
A = [1 1 1; 10 4 5; 2 2 6];
b = [100; 600; 300];

[x, profit] = glpk(c, A, b, zeros(3, 1), [], 'UUU', 'CCC', -1);
fprintf('Any amounts:   %.2f  %.2f  %.2f   profit %.2f\\n', x, profit);

[x, profit] = glpk(c, A, b, zeros(3, 1), [], 'UUU', 'III', -1);
fprintf('Whole numbers: %d  %d  %d   profit %d\\n', x, profit);
`,

  "Fuzzy logic: how much to tip": `% Service and food decide about the tip (package fuzzy-logic-toolkit)
pkg load fuzzy-logic-toolkit
a = newfis('tipper');
a = addvar(a, 'input', 'service', [0 10]);
a = addmf(a, 'input', 1, 'poor', 'gaussmf', [1.5 0]);
a = addmf(a, 'input', 1, 'good', 'gaussmf', [1.5 5]);
a = addmf(a, 'input', 1, 'excellent', 'gaussmf', [1.5 10]);
a = addvar(a, 'input', 'food', [0 10]);
a = addmf(a, 'input', 2, 'rancid', 'trapmf', [-1 0 1 3]);
a = addmf(a, 'input', 2, 'delicious', 'trapmf', [7 9 10 11]);
a = addvar(a, 'output', 'tip', [0 30]);
a = addmf(a, 'output', 1, 'cheap', 'trimf', [0 5 10]);
a = addmf(a, 'output', 1, 'average', 'trimf', [10 15 20]);
a = addmf(a, 'output', 1, 'generous', 'trimf', [20 25 30]);

% service, food, tip, weight, 2 = or
a = addrule(a, [1 1 1 1 2; 2 0 2 1 1; 3 2 3 1 2]);

for service = [2 5 9]
  fprintf('Service %d, food 8: tip %.1f %%\\n', service, evalfis([service 8], a));
end
plotmf(a, 'input', 1);
`,

  "Neural network: learning XOR": `% A network with one hidden layer learns the exclusive or (package nnet)
pkg load nnet
rand('seed', 1);
P = [0 0 1 1; 0 1 0 1];          % the four inputs, one in each column
T = [0 1 1 0];                   % what should come out

net = newff([0 1; 0 1], [4 1], {'tansig', 'purelin'}, 'trainlm');
net.trainParam.epochs = 100;
net.trainParam.show = 10;
net = train(net, P, T);

Y = sim(net, P);
for k = 1:4
  fprintf('%d xor %d = %.3f\\n', P(1, k), P(2, k), Y(k));
end
`,

  "Animation: a bouncing ball": `% drawnow shows the figure as it is now. Stop ends it.
y = 10; v = 0; dt = 0.04; g = 9.81;

figure;
h = plot(5, y, 'ro', 'markersize', 20, 'markerfacecolor', 'r');
axis([0 10 0 11]); grid on;

for k = 1:200
  v = v - g * dt;
  y = y + v * dt;
  if y < 0.5
    y = 0.5;
    v = -0.85 * v;
  end
  set(h, 'ydata', y);
  title(sprintf('t = %.1f s', k * dt));
  drawnow;
  pause(0.02);
end
`,

  "Files: write and read a table": `% The file appears in the Files tab
temperatures = [21.5 23.1 19.8 25.4 24.9 22.3 20.7];
days = {'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'};

f = fopen('week.csv', 'w');
fprintf(f, 'day,temperature\\n');
for k = 1:7
  fprintf(f, '%s,%.1f\\n', days{k}, temperatures(k));
end
fclose(f);

f = fopen('week.csv', 'r');
fgetl(f);                        % the line with the names
data = textscan(f, '%s %f', 'delimiter', ',');
fclose(f);

[top, k] = max(data{2});
fprintf('%d days read. Warmest: %s with %.1f degrees\\n', numel(data{2}), data{1}{k}, top);
`,
};
