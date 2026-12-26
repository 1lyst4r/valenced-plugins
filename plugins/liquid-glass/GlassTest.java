package dev.glass;

// Imports
import android.animation.ArgbEvaluator;
import android.animation.ValueAnimator;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.graphics.BlendMode;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.ColorFilter;
import android.graphics.ColorMatrix;
import android.graphics.ColorMatrixColorFilter;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Outline;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.PorterDuff;
import android.graphics.RadialGradient;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.RenderEffect;
import android.graphics.RenderNode;
import android.graphics.RuntimeShader;
import android.graphics.Shader;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.LayerDrawable;
import android.graphics.drawable.RippleDrawable;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.view.MotionEvent;
import android.view.PixelCopy;
import android.view.SurfaceView;
import android.view.TextureView;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewOutlineProvider;
import android.view.ViewParent;
import android.view.ViewTreeObserver;
import android.view.WindowInsets;
import android.view.animation.LinearInterpolator;
import android.view.inspector.WindowInspector;
import android.widget.CompoundButton;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.AbsListView;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import app.valenced.plugins.PluginBuilder;
import app.valenced.plugins.PluginBuilderKt;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.WeakHashMap;
import kotlin.Unit;

public final class GlassTest {

	// Variables
	private static final String SHADER = String.join("\n",
		"uniform shader content;",
		"uniform float2 size;",
		"uniform float radius;",
		"uniform float bezel;",
		"uniform float bend;",
		"uniform float3 tone;",
		"uniform float amount;",
		"uniform float rich;",
		"uniform float body;",
		"uniform float lift;",
		"half4 main(float2 point) {",
		"  float2 center = size * 0.5;",
		"  float2 from = point - center;",
		"  float2 edge = abs(from) - (center - radius);",
		"  float depth = radius - length(max(edge, 0.0)) - min(max(edge.x, edge.y), 0.0);",
		"  float ramp = clamp(1.0 - depth / bezel, 0.0, 1.0);",
		"  float2 wide = abs(from) - (center - min(radius * 1.5, min(center.x, center.y)));",
		"  float2 normal = max(wide.x, wide.y) > 0.0 ? normalize(max(wide, 0.0)) : (wide.x > wide.y ? float2(1.0, 0.0) : float2(0.0, 1.0));",
		"  float2 shift = sign(from) * normal * (1.0 - sqrt(1.0 - ramp * ramp)) * bend;",
		"  half4 color = content.eval(point - shift);",
		"  color.r = content.eval(point - shift * 1.12).r;",
		"  color.b = content.eval(point - shift * 0.88).b;",
		"  color.rgb = mix(half3(dot(color.rgb, half3(0.299, 0.587, 0.114))), color.rgb, rich);",
		"  color.rgb = mix(color.rgb, half3(tone), amount);",
		"  color.rgb *= 1.0 - 0.25 * smoothstep(0.7, 1.0, ramp);",
		"  color.rgb += half3(lift + ramp * ramp * body);",
		"  return color;",
		"}");
	private static final String RIM = String.join("\n",
		"uniform float2 size;",
		"uniform float radius;",
		"uniform float2 light;",
		"half4 main(float2 point) {",
		"  float2 center = size * 0.5;",
		"  float2 from = point - center;",
		"  float2 wide = abs(from) - (center - min(radius * 1.5, min(center.x, center.y)));",
		"  float2 normal = max(wide.x, wide.y) > 0.0 ? normalize(max(wide, 0.0)) : (wide.x > wide.y ? float2(1.0, 0.0) : float2(0.0, 1.0));",
		"  float lit = abs(dot(sign(from) * normal, light));",
		"  return half4(0.02 + 0.5 * pow(lit, 6.0));",
		"}");
	private static final Map<View, Pane> panes = new LinkedHashMap<>();
	private static final Map<View, RenderNode> backdrops = new LinkedHashMap<>();
	private static final Map<View, RenderNode> pages = new WeakHashMap<>();
	private static final Map<View, Bitmap> frames = new WeakHashMap<>();
	private static final Map<View, Film> films = new WeakHashMap<>();
	private static final Map<View, Drawable> bare = new WeakHashMap<>();
	private static final Paint smooth = new Paint(Paint.FILTER_BITMAP_FLAG);
	private static final Map<View, ViewTreeObserver.OnPreDrawListener> windows = new LinkedHashMap<>();
	private static final Map<View, View> feelers = new LinkedHashMap<>();
	private static final Map<Drawable, Boolean> rounded = new WeakHashMap<>();
	private static final Map<Drawable, Boolean> solids = new WeakHashMap<>();
	private static final Map<View, Reach> reaches = new LinkedHashMap<>();
	private static final Map<View, Chip> chips = new WeakHashMap<>();
	private static final Map<View, Strip> strips = new LinkedHashMap<>();
	private static final Set<ViewGroup> opened = Collections.newSetFromMap(new WeakHashMap<>());
	private static final Set<ViewGroup> padded = Collections.newSetFromMap(new WeakHashMap<>());
	private static final Map<View, Integer> calmed = new WeakHashMap<>();
	private static final Set<View> outlined = Collections.newSetFromMap(new WeakHashMap<>());
	private static final Set<View> edged = Collections.newSetFromMap(new WeakHashMap<>());
	private static final Bitmap dot = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
	private static final Canvas pen = new Canvas(dot);
	private static final Map<View, Boolean> moving = new WeakHashMap<>();
	private static final Handler handler = new Handler(Looper.getMainLooper());
	private static final Runnable ticker = GlassTest::tick;
	private static final SensorEventListener tilt = new SensorEventListener() {
		@Override
		public void onSensorChanged(SensorEvent event) {
			float next = -event.values[0] / SensorManager.GRAVITY_EARTH * 45;
			if (Math.abs(next - angle) < 4) return;
			angle = next;
			for (Pane pane : panes.values()) {
				pane.glass.lean();
				pane.view.invalidate();
			}
		}

		@Override
		public void onAccuracyChanged(Sensor sensor, int accuracy) {
		}
	};
	private static Context app;
	private static int dim;
	private static int beat;
	private static int seen;
	private static int waited;
	private static long drawn;
	private static boolean quick;
	private static boolean lite;
	private static int timed;
	private static int slow;
	private static Bitmap screen;
	private static boolean sampling;
	private static final Map<View, Long> sampled = new WeakHashMap<>();
	private static final Map<View, Drawable> judged = new WeakHashMap<>();
	private static float angle;
	private static boolean leaning;
	private static float tapX;
	private static float tapY;
	private static long tapped;

	// Plugin
	public static final PluginBuilder plugin = PluginBuilderKt.plugin(builder -> {
		builder.start(scope -> {
			scope.withAppContext(found -> {
				handler.post(() -> start(found));
				return Unit.INSTANCE;
			});
			return Unit.INSTANCE;
		});
		builder.stop(scope -> {
			handler.post(GlassTest::stop);
			return Unit.INSTANCE;
		});
		return Unit.INSTANCE;
	});

	// Functions
	private static void start(Context found) {
		if (Build.VERSION.SDK_INT < 31) {
			toast(found, "Liquid Glass needs Android 12 or newer. This phone has " + Build.VERSION.RELEASE + ".");
			return;
		}
		app = found;
		lite = false;
		timed = 0;
		slow = 0;
		handler.postDelayed(ticker, 500);
	}

	private static void stop() {
		handler.removeCallbacksAndMessages(null);
		sampling = false;
		sampled.clear();
		judged.clear();
		screen = null;
		if (leaning) app.getSystemService(SensorManager.class).unregisterListener(tilt);
		leaning = false;
		for (Map.Entry<View, ViewTreeObserver.OnPreDrawListener> entry : windows.entrySet())
			entry.getKey().getViewTreeObserver().removeOnPreDrawListener(entry.getValue());
		windows.clear();
		for (Map.Entry<View, View> entry : feelers.entrySet()) ((ViewGroup) entry.getKey()).removeView(entry.getValue());
		feelers.clear();
		for (Pane pane : panes.values()) pane.remove();
		panes.clear();
		for (Map.Entry<View, Strip> entry : strips.entrySet()) entry.getValue().remove(entry.getKey());
		strips.clear();
		for (Map.Entry<View, Reach> entry : reaches.entrySet()) entry.getValue().remove(entry.getKey());
		reaches.clear();
		for (Map.Entry<View, Chip> entry : chips.entrySet())
			if (entry.getKey().getBackground() == entry.getValue()) entry.getKey().setBackground(entry.getValue().original);
		chips.clear();
		for (View view : edged) if (view.getForeground() instanceof Chip) view.setForeground(null);
		edged.clear();
		for (ViewGroup group : opened) group.setClipChildren(true);
		opened.clear();
		for (ViewGroup group : padded) group.setClipToPadding(true);
		padded.clear();
		for (Map.Entry<View, Integer> entry : calmed.entrySet()) entry.getKey().setOverScrollMode(entry.getValue());
		calmed.clear();
		for (View view : outlined) view.setClipToOutline(false);
		outlined.clear();
		backdrops.clear();
		pages.clear();
		frames.clear();
		films.clear();
		for (Map.Entry<View, Drawable> entry : bare.entrySet())
			if (entry.getKey().getBackground() == null) entry.getKey().setBackground(entry.getValue());
		bare.clear();
		moving.clear();
	}

	private static void tick() {
		try {
			boolean due = beat != seen && (SystemClock.uptimeMillis() - drawn > 100 || ++waited >= 4);
			if (due) {
				seen = beat;
				waited = 0;
			}
			rounded.clear();
			solids.clear();
			moving.clear();
			windows.keySet().removeIf(window -> !window.isAttachedToWindow());
			feelers.entrySet().removeIf(entry -> {
				if (entry.getKey().isAttachedToWindow()) return false;
				((ViewGroup) entry.getKey()).removeView(entry.getValue());
				return true;
			});
			panes.values().removeIf(pane -> {
				if (pane.root.isAttachedToWindow()) return false;
				pane.remove();
				return true;
			});
			backdrops.keySet().removeIf(window -> !window.isAttachedToWindow());
			for (Pane pane : panes.values()) if (!pane.ready) pane.view.invalidate();
			for (View window : WindowInspector.getGlobalWindowViews()) {
				if (!window.isAttachedToWindow()) continue;
				if (!windows.containsKey(window)) {
					ViewTreeObserver.OnPreDrawListener watcher = () -> frame(window);
					windows.put(window, watcher);
					window.getViewTreeObserver().addOnPreDrawListener(watcher);
					window.invalidate();
					if (window instanceof FrameLayout) {
						View feeler = new View(window.getContext()) {
							@Override
							public boolean onTouchEvent(MotionEvent event) {
								if (event.getActionMasked() != MotionEvent.ACTION_DOWN) return false;
								tapX = event.getRawX();
								tapY = event.getRawY();
								tapped = event.getEventTime();
								for (Pane pane : panes.values())
									if (pane.root == window && (pane.bar || pane.header || pane.view.getHeight() <= dp(72))) pane.press(tapX, tapY);
								return false;
							}

							@Override
							protected void onMeasure(int width, int height) {
								setMeasuredDimension(MeasureSpec.getMode(width) == MeasureSpec.EXACTLY ? MeasureSpec.getSize(width) : 0,
									MeasureSpec.getMode(height) == MeasureSpec.EXACTLY ? MeasureSpec.getSize(height) : 0);
							}
						};
						feeler.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
						((ViewGroup) window).addView(feeler, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
						feelers.put(window, feeler);
					}
				}
				search(window);
				if (due) trim(window, window);
			}
			reaches.entrySet().removeIf(entry -> {
				if (entry.getKey().isAttachedToWindow()) return false;
				entry.getValue().remove(entry.getKey());
				return true;
			});

			boolean front = panes.values().stream().anyMatch(pane -> pane.root.hasWindowFocus());
			if (front != leaning) {
				leaning = front;
				SensorManager sensors = app.getSystemService(SensorManager.class);
				if (front) sensors.registerListener(tilt, sensors.getDefaultSensor(Sensor.TYPE_GRAVITY), SensorManager.SENSOR_DELAY_UI);
				else sensors.unregisterListener(tilt);
			}
		} catch (RuntimeException error) {
			fail(error);
			return;
		}
		handler.postDelayed(ticker, 500);
	}

	private static boolean frame(View root) {
		try {
			dim = 0;
			drawn = SystemClock.uptimeMillis();
			if (!lite) {
				long began = System.nanoTime();
				root.getViewTreeObserver().registerFrameCommitCallback(() -> {
					long took = System.nanoTime() - began;
					handler.post(() -> {
						if (lite || windows.isEmpty()) return;
						if (took > 24_000_000) slow++;
						if (++timed < 120) return;
						lite = slow > timed / 2;
						timed = 0;
						slow = 0;
						if (!lite) return;
						stop();
						handler.postDelayed(ticker, 500);
					});
				});
			}
			scan(root, root);
			if (++beat % 6 == 0) {
				quick = true;
				try {
					trim(root, root);
				} finally {
					quick = false;
				}
			}
			shoot(root);
			for (Pane pane : new ArrayList<>(panes.values())) {
				if (pane.root != root) continue;
				boolean home = pane.view.isAttachedToWindow() && pane.view.getRootView() == root;
				if (home && pane.view.isShown()) {
					pane.away = 0;
					pane.update(true);
					continue;
				}
				if (home && ++pane.away < 30) continue;
				pane.remove();
				panes.remove(pane.view);
			}
			look(root);
			handler.removeCallbacksAndMessages(root);
			handler.postDelayed(() -> look(root), root, 120);
			boolean glassy = panes.values().stream().anyMatch(pane -> pane.root == root);
			for (Iterator<Map.Entry<View, Strip>> list = strips.entrySet().iterator(); list.hasNext();) {
				Map.Entry<View, Strip> entry = list.next();
				View view = entry.getKey();
				if (view.isAttachedToWindow() && view.getRootView() != root) continue;
				if (glassy && view.isAttachedToWindow() && footer(view, root)) {
					entry.getValue().cover(view);
					continue;
				}
				entry.getValue().remove(view);
				list.remove();
			}
		} catch (RuntimeException error) {
			fail(error);
		}
		return true;
	}

	private static void look(View root) {
		long now = SystemClock.uptimeMillis();
		if (Build.VERSION.SDK_INT < 34 || !root.isAttachedToWindow()) return;
		if (panes.values().stream().noneMatch(pane -> pane.root == root && pane.flips)) return;
		if (sampling || now - sampled.getOrDefault(root, 0L) < 100) {
			handler.removeCallbacksAndMessages(root);
			handler.postDelayed(() -> look(root), root, 120);
			return;
		}
		int width = root.getWidth() / 6;
		int height = root.getHeight() / 6;
		if (width == 0 || height == 0) return;
		if (screen == null || screen.getWidth() != width || screen.getHeight() != height) screen = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
		Bitmap into = screen;
		PixelCopy.Request request;
		try {
			request = PixelCopy.Request.Builder.ofWindow(root)
				.setSourceRect(new Rect(0, 0, root.getWidth(), root.getHeight()))
				.setDestinationBitmap(into)
				.build();
		} catch (IllegalArgumentException surfaceGone) {
			return;
		}
		sampled.put(root, now);
		sampling = true;
		PixelCopy.request(request, handler::post, result -> {
			sampling = false;
			if (result.getStatus() != PixelCopy.SUCCESS || !root.isAttachedToWindow()) return;
			for (Pane pane : panes.values()) if (pane.root == root && pane.flips) pane.judge(into);
		});
	}

	private static void shoot(View root) {
		Set<View> skip = new LinkedHashSet<>();
		Set<View> holders = new LinkedHashSet<>();
		boolean needed = false;
		for (Pane pane : panes.values()) {
			if (pane.root != root || pane.view.getRootView() != root || !pane.view.isShown()) continue;
			needed |= !pane.header || pane.open;
			skip.add(pane.view);
			for (View step = (View) pane.view.getParent(); step != root; step = (View) step.getParent()) holders.add(step);
		}
		if (!needed) return;
		holders.add(root);
		RenderNode node = backdrops.computeIfAbsent(root, key -> new RenderNode("backdrop"));
		node.setPosition(0, 0, root.getWidth(), root.getHeight());
		sketch(node.beginRecording(), (ViewGroup) root, skip, holders);
		node.endRecording();
	}

	private static void calm(View view) {
		if (view.getOverScrollMode() == View.OVER_SCROLL_NEVER || !view.canScrollVertically(-1) && !view.canScrollVertically(1)) return;
		calmed.put(view, view.getOverScrollMode());
		view.setOverScrollMode(View.OVER_SCROLL_NEVER);
	}

	private static void sketch(Canvas canvas, ViewGroup parent, Set<View> skip, Set<View> holders) {
		calm(parent);
		if (parent.getBackground() != null) parent.getBackground().draw(canvas);
		List<View> glassed = new ArrayList<>();
		for (int index = 0; index < parent.getChildCount(); index++) {
			View child = parent.getChildAt(index);
			if (skip.contains(child)) {
				glassed.add(child);
				continue;
			}
			if (child.getVisibility() != View.VISIBLE || child.getAlpha() == 0 || child.getTransitionAlpha() == 0 || covered(parent, index, skip)) continue;
			if (glassed.stream().anyMatch(under -> child.getLeft() >= under.getLeft() && child.getTop() >= under.getTop() && child.getRight() <= under.getRight() && child.getBottom() <= under.getBottom())) continue;
			int saved = child.getAlpha() < 1 ? canvas.saveLayerAlpha((RectF) null, (int) (child.getAlpha() * 255)) : canvas.save();
			Pane.move(canvas, parent, child);
			calm(child);
			if (holders.contains(child)) {
				sketch(canvas, (ViewGroup) child, skip, holders);
			} else if (child instanceof ViewGroup && moving.computeIfAbsent(child, GlassTest::video)) {
				sketch(canvas, (ViewGroup) child, skip, holders);
			} else if (child.getClass().getName().contains("RecyclerView")) {
				RenderNode page = pages.computeIfAbsent(child, key -> new RenderNode("page"));
				page.setPosition(0, 0, child.getWidth(), child.getHeight());
				Canvas inner = page.beginRecording(child.getWidth(), child.getHeight());
				inner.translate(-child.getScrollX(), -child.getScrollY());
				child.draw(inner);
				page.endRecording();
				canvas.drawRenderNode(page);
			} else if (child instanceof TextureView || child instanceof SurfaceView) {
				Rect whole = new Rect(0, 0, child.getWidth(), child.getHeight());
				Rect seen = new Rect();
				Rect behind = new Rect();
				child.getGlobalVisibleRect(seen);
				seen.inset(-(int) dp(40), -(int) dp(40));
				if (!lite && whole.width() >= 3 && whole.height() >= 3 && skip.stream().anyMatch(pane -> pane.getGlobalVisibleRect(behind) && Rect.intersects(seen, behind))) {
					Bitmap frame;
					if (child instanceof SurfaceView) frame = films.computeIfAbsent(child, key -> new Film()).roll((SurfaceView) child);
					else {
						frame = frames.get(child);
						if (frame == null || frame.getWidth() != whole.width() / 3 || frame.getHeight() != whole.height() / 3) {
							frame = Bitmap.createBitmap(whole.width() / 3, whole.height() / 3, Bitmap.Config.ARGB_8888);
							frames.put(child, frame);
						}
						((TextureView) child).getBitmap(frame);
					}
					if (frame != null) canvas.drawBitmap(frame, null, whole, smooth);
				}
			} else {
				canvas.translate(-child.getScrollX(), -child.getScrollY());
				child.draw(canvas);
			}
			canvas.restoreToCount(saved);
		}
	}

	private static boolean video(View view) {
		if (view instanceof TextureView || view instanceof SurfaceView) return true;
		if (!(view instanceof ViewGroup)) return false;
		for (int index = 0; index < ((ViewGroup) view).getChildCount(); index++) if (video(((ViewGroup) view).getChildAt(index))) return true;
		return false;
	}

	private static boolean covered(ViewGroup parent, int index, Set<View> skip) {
		View child = parent.getChildAt(index);
		if (!child.getMatrix().isIdentity()) return false;
		for (int next = index + 1; next < parent.getChildCount(); next++) {
			View above = parent.getChildAt(next);
			Drawable back = above.getBackground();
			if (above.getVisibility() != View.VISIBLE || above.getAlpha() < 1 || above.getTransitionAlpha() < 1 || back == null || back.getBounds().isEmpty() || skip.contains(above) || !above.getMatrix().isIdentity()) continue;
			if (above.getLeft() > child.getLeft() || above.getTop() > child.getTop() || above.getRight() < child.getRight() || above.getBottom() < child.getBottom()) continue;
			Boolean solid = solids.get(back);
			if (solid == null) {
				solid = Color.alpha(color(back, above.getWidth() / 2, above.getHeight() / 2)) == 255 && Color.alpha(color(back, 2, 2)) == 255;
				solids.put(back, solid);
			}
			if (solid) return true;
		}
		return false;
	}

	private static void fail(RuntimeException error) {
		Log.e("LiquidGlass", "turned off", error);
		copy(Log.getStackTraceString(error));
		toast(app, "Liquid Glass turned itself off. The error is copied.");
		stop();
	}

	private static void scan(View view, View root) {
		if (view.getVisibility() != View.VISIBLE || view.getAlpha() == 0 || panes.containsKey(view)) return;
		if (view != root) {
			if (panel(view, root)) {
				panes.put(view, new Pane(view, root, false, dp(view instanceof ScrollView ? 16 : 24)));
				return;
			}
			if (dock(view, root)) {
				panes.put(view, new Pane(view, root, true, dp(28)));
				return;
			}
			if (floating(view, root)) {
				panes.put(view, new Pane(view, root, false, dp(24)));
				return;
			}
			if (bubble(view, root)) {
				panes.put(view, new Pane(view, root, false, dp(20)));
				return;
			}
			if (field(view, root)) {
				panes.put(view, new Pane(view, root, false, view.getHeight() / 2f));
				return;
			}
			if (crown(view, root) || rail(view, root)) {
				panes.put(view, new Pane(view, root, false, 0));
				return;
			}
			if (footer(view, root)) strips.putIfAbsent(view, new Strip());
		}
		if (shade(view, root)) dim = color(view.getBackground(), 1, 1);
		if (!(view instanceof ViewGroup)) return;
		ViewGroup group = (ViewGroup) view;
		if (view != root && (reaches.containsKey(view) || list(view, root))) {
			for (View step = view; step != root; step = (View) step.getParent()) {
				ViewGroup parent = (ViewGroup) step.getParent();
				if (!parent.getClipChildren()) continue;
				parent.setClipChildren(false);
				opened.add(parent);
			}
			if (group.getClipToPadding()) {
				group.setClipToPadding(false);
				padded.add(group);
			}
			boolean crowned = panes.values().stream().anyMatch(pane -> pane.header && pane.root == root);
			reaches.computeIfAbsent(view, list -> new Reach()).stretch(view, root, crowned);
		}
		for (int index = 0; index < group.getChildCount(); index++) scan(group.getChildAt(index), root);
	}

	private static boolean list(View view, View root) {
		if (view.getWidth() != root.getWidth() || view.getHeight() < root.getHeight() / 2) return false;
		if (!view.canScrollVertically(-1) && !view.canScrollVertically(1)) return false;
		int at = rest(view, root);
		return at <= root.getHeight() / 3 && at + view.getHeight() < root.getHeight() && panes.values().stream().anyMatch(pane -> pane.bar && pane.root == root);
	}

	private static int rest(View view, View root) {
		int at = 0;
		for (View step = view; step != root; step = (View) step.getParent()) at += step.getTop() - ((View) step.getParent()).getScrollY();
		return at;
	}

	private static boolean panel(View view, View root) {
		int width = view.getWidth();
		int height = view.getHeight();
		boolean sheet = width == root.getWidth();
		boolean menu = view instanceof ScrollView && width >= root.getWidth() * 0.4f && width <= root.getWidth() * 0.9f;
		Drawable back = view.getBackground();
		boolean dialog = !sheet && width >= root.getWidth() * 0.85f && view instanceof ViewGroup
			&& ((ViewGroup) view).getChildCount() > 0 && ((ViewGroup) view).getChildAt(0) instanceof ScrollView;
		if (back == null || height < dp(120) || !sheet && !menu && !dialog) return false;
		Boolean known = rounded.get(back);
		if (known == null) {
			if (back.getBounds().isEmpty()) return false;
			known = Color.alpha(color(back, width / 2, height / 2)) == 255 && Color.alpha(color(back, 2, 2)) == 0;
			rounded.put(back, known);
		}
		return known;
	}

	private static boolean dock(View view, View root) {
		int width = view.getWidth();
		int height = view.getHeight();
		if (!(view instanceof ViewGroup) || width < root.getWidth() * 0.85f || width >= root.getWidth()) return false;
		int wrap = ((View) view.getParent()).getHeight();
		if (height < dp(48) || height > dp(110) || wrap != 0 && Math.abs(wrap - height) > dp(2)) return false;
		int foot = height;
		for (View step = view; step != root; step = (View) step.getParent()) foot += step.getTop();
		return Math.abs(root.getHeight() - inset(root) - foot) <= dp(2) || Math.abs(root.getHeight() - foot) <= dp(2);
	}

	private static boolean floating(View view, View root) {
		int width = view.getWidth();
		int height = view.getHeight();
		if (!(view instanceof ViewGroup) || view.getBackground() == null) return false;
		boolean card = width >= root.getWidth() * 0.85f && width < root.getWidth() && height >= dp(48) && height <= dp(110);
		boolean button = width == height && Math.abs(width - dp(48)) <= dp(2);
		if (!card && !button || top(view) < root.getHeight() / 2) return false;
		ViewGroup group = (ViewGroup) view;
		for (int index = 0; index < group.getChildCount(); index++) {
			View child = group.getChildAt(index);
			if (card && child.getWidth() == width && child.getHeight() >= dp(48) && child.getHeight() < height && child.getBackground() != null) return false;
		}
		for (View step = view; step != root; step = (View) step.getParent())
			if (step.getHeight() == 0) return true;
		return false;
	}

	private static boolean bubble(View view, View root) {
		int size = view.getWidth();
		if (!(view instanceof ViewGroup) || view.getHeight() != size || Math.abs(size - dp(40)) > dp(2) || view.getBackground() == null) return false;
		int[] spot = new int[2];
		view.getLocationOnScreen(spot);
		return Math.abs(spot[0] + size + dp(16) - root.getWidth()) <= dp(2) && spot[1] > root.getHeight() / 2;
	}

	private static boolean field(View view, View root) {
		if (!(view instanceof ViewGroup) || view.getBackground() == null || view.getWidth() < root.getWidth() * 0.55f || view.getHeight() < dp(28) || view.getHeight() > dp(36)) return false;
		int[] spot = new int[2];
		view.getLocationOnScreen(spot);
		int status = root.getRootWindowInsets().getInsets(WindowInsets.Type.statusBars()).top;
		return spot[1] >= status && spot[1] <= status + dp(22) && ((ViewGroup) view).getChildCount() > 0 && view.isFocusable() && !scrolling(view, root);
	}

	private static boolean crown(View view, View root) {
		if (!(view instanceof ViewGroup) || view.getWidth() != root.getWidth() || top(view) != 0) return false;
		int status = root.getRootWindowInsets().getInsets(WindowInsets.Type.statusBars()).top;
		return status > 0 && Math.abs(view.getHeight() - status - dp(56)) <= dp(2);
	}

	private static void trim(View view, View root) {
		if (view.getVisibility() != View.VISIBLE || view.getClass().getName().startsWith("com.discord.reactions.") || crown(view, root)) return;
		Drawable back = view.getBackground();
		boolean known = view.getWidth() > 0 && view.getHeight() > 0 && judged.containsKey(view) && judged.get(view) == back;
		if (view.getWidth() > 0 && view.getHeight() > 0) judged.put(view, back);
		if (view.getForeground() instanceof Chip && view.getWidth() > 0 && (back == null || Color.alpha(color(back, view.getWidth() / 2, view.getHeight() / 2)) == 0))
			view.setForeground(null);
		if (!(quick && known) && back != null && !(back instanceof Chip) && !(view.getForeground() instanceof Chip) && !(view instanceof ImageView) && !(view instanceof CompoundButton) && !panes.containsKey(view)
			&& view.getHeight() >= dp(28) && view.getWidth() >= dp(28)) {
			int width = view.getWidth();
			int height = view.getHeight();
			int fill = back.getBounds().isEmpty() ? 0 : color(back, width / 2, height / 2);
			if (Color.alpha(fill) > 0) {
				float up = curve(back, width, height, true);
				float down = curve(back, width, height, false);
				if (up < dp(4)) up = 0;
				if (down < dp(4)) down = 0;
				int[] spot = new int[2];
				view.getLocationOnScreen(spot);
				boolean inset = spot[0] >= dp(8) && spot[0] + width <= view.getRootView().getWidth() - dp(8);
				boolean band = up == 0 && down == 0 && !inset && width == root.getWidth() && height <= dp(72) && sheeted(view, root);
				boolean card = up > 0 && down > 0 || inset && (up > 0 || down > 0 || stacked(view, fill)) || band;
				float[] hsv = new float[3];
				Color.colorToHSV(fill, hsv);
				if (card && (hsv[1] >= 0.2f || hsv[2] <= 0.8f)) {
					long used = panes.values().stream().filter(pane -> pane.root == root && !pane.bar && !pane.crown).count();
					if (band) {
						bare.put(view, back);
						view.setBackground(null);
					} else if (view != root && up > 0 && down > 0 && height <= dp(300) && !(height <= dp(48) && width >= root.getWidth() * 0.6f) && !lite && used < 24 && !scrolling(view, root) && !inside(view, root) && !tall(view, root)) {
						panes.put(view, new Pane(view, root, false, Math.min(up, height / 2f), height > dp(48) && height <= dp(72) && width >= root.getWidth() * 0.85f));
					} else {
						boolean group = inset && width >= root.getWidth() * 0.85f && up == 0 != (down == 0) || inset && width >= root.getWidth() * 0.85f && up == 0 && down == 0 && stacked(view, fill);
						int fadeTop = !group ? 0 : up > 0 ? 0x4CFFFFFF : down > 0 ? 0x20FFFFFF : 0x28FFFFFF;
						int fadeBottom = !group ? 0 : up > 0 ? 0x28FFFFFF : down > 0 ? 0x12FFFFFF : 0x20FFFFFF;
						if (!(back instanceof LayerDrawable) || back instanceof RippleDrawable) {
							Chip chip = new Chip(back, up, down, hsv[1] > 0.35f && hsv[2] > 0.35f ? 230 : 140, fadeTop, fadeBottom);
							chips.put(view, chip);
							chip.wear(view);
						} else if (view.getForeground() == null) {
							view.setForeground(new Chip(new ColorDrawable(), up, down, 255, fadeTop, fadeBottom));
							edged.add(view);
						}
						if (group) {
							if (!view.getClipToOutline()) outlined.add(view);
							view.setClipToOutline(true);
							view.invalidateOutline();
						}
					}
				}
			}
		}
		if (!(view instanceof ViewGroup)) return;
		ViewGroup group = (ViewGroup) view;
		for (int index = 0; index < group.getChildCount(); index++) trim(group.getChildAt(index), root);
	}

	private static boolean scrolling(View view, View root) {
		for (View step = (View) view.getParent(); step != root; step = (View) step.getParent()) {
			if (panes.containsKey(step)) return false;
			if (step instanceof ScrollView || step instanceof AbsListView || step.getClass().getName().contains("RecyclerView")
				|| step.canScrollVertically(-1) || step.canScrollVertically(1)) return true;
		}
		return false;
	}

	private static boolean tall(View view, View root) {
		for (View step = (View) view.getParent(); step != root; step = (View) step.getParent())
			if (step.getBackground() != null && step.getHeight() > dp(300) && step.getWidth() < root.getWidth() - dp(8)) return true;
		return false;
	}

	private static boolean inside(View view, View root) {
		for (View step = (View) view.getParent(); step != root; step = (View) step.getParent()) {
			Pane pane = panes.get(step);
			if (pane != null && (pane.bar || pane.crown)) return true;
		}
		return false;
	}

	private static float curve(Drawable back, int width, int height, boolean top) {
		int reach = Math.min(width, height) / 2;
		int gap = 0;
		while (gap < reach && Color.alpha(color(back, gap, top ? gap : height - 1 - gap)) == 0) gap++;
		return gap < reach ? gap * 3.41f : 0;
	}

	private static boolean stacked(View view, int fill) {
		return joined(view, fill, -1) || joined(view, fill, 1);
	}

	private static boolean joined(View view, int fill, int step) {
		if (!(view.getParent() instanceof ViewGroup)) return false;
		ViewGroup group = (ViewGroup) view.getParent();
		int at = group.indexOfChild(view) + step;
		if (at < 0 || at >= group.getChildCount()) return false;
		View next = group.getChildAt(at);
		Drawable other = next.getBackground();
		if (other instanceof Chip) other = ((Chip) other).original;
		return next.getVisibility() == View.VISIBLE && other != null && !other.getBounds().isEmpty() && next.getWidth() == view.getWidth()
			&& next.getLeft() == view.getLeft() && color(other, next.getWidth() / 2, next.getHeight() / 2) == fill;
	}

	private static boolean sheeted(View view, View root) {
		int[] spot = new int[2];
		view.getLocationOnScreen(spot);
		for (Pane pane : panes.values()) {
			if (pane.root != root || pane.bar || pane.crown || pane.view.getWidth() < view.getWidth()) continue;
			int[] at = new int[2];
			pane.view.getLocationOnScreen(at);
			if (spot[1] >= at[1] && spot[1] + view.getHeight() <= at[1] + pane.view.getHeight()) return true;
		}
		return false;
	}

	private static boolean rail(View view, View root) {
		int width = view.getWidth();
		return view instanceof ViewGroup && view.getLeft() == 0 && width >= dp(64) && width <= dp(80)
			&& view.getHeight() >= root.getHeight() * 0.6f && ((View) view.getParent()).getWidth() == root.getWidth() && top(view) > 0;
	}

	private static boolean footer(View view, View root) {
		if (view.getWidth() != root.getWidth() || view.getBackground() == null) return false;
		int inset = inset(root);
		return inset > 0 && Math.abs(top(view) - (root.getHeight() - inset)) <= dp(2) && view.getHeight() >= inset;
	}

	private static boolean shade(View view, View root) {
		if (view.getWidth() != root.getWidth() || view.getBackground() == null || view.getHeight() < root.getHeight() / 2) return false;
		if (Math.abs(top(view) + view.getHeight() - (root.getHeight() - inset(root))) > dp(2)) return false;
		int alpha = Color.alpha(color(view.getBackground(), 1, 1));
		return alpha > 0 && alpha < 255;
	}

	private static int inset(View root) {
		return root.getRootWindowInsets().getInsets(WindowInsets.Type.navigationBars()).bottom;
	}

	private static int top(View view) {
		int[] spot = new int[2];
		view.getLocationOnScreen(spot);
		return spot[1];
	}

	private static int color(Drawable drawable, int x, int y) {
		if (drawable instanceof BitmapDrawable && ((BitmapDrawable) drawable).getBitmap() != null && ((BitmapDrawable) drawable).getBitmap().getConfig() == Bitmap.Config.HARDWARE) return Color.BLACK;
		dot.eraseColor(Color.TRANSPARENT);
		int saved = pen.save();
		pen.translate(-x, -y);
		drawable.draw(pen);
		pen.restoreToCount(saved);
		return dot.getPixel(0, 0);
	}

	private static void search(View window) {
		for (Pane pane : panes.values()) if (pane.typing) return;
		View view = input(window, window);
		while (view != null && view.getWidth() < window.getWidth() * 0.85f)
			view = view.getParent() instanceof View ? (View) view.getParent() : null;
		if (!(view instanceof ViewGroup) || view == window || view.getHeight() > dp(200)) return;
		Pane old = panes.remove(view);
		if (old != null) old.remove();
		panes.put(view, new Pane(view, window, true, dp(28)));
		window.invalidate();
	}

	private static View input(View view, View root) {
		if (view instanceof EditText && view.isShown()) {
			int[] spot = new int[2];
			view.getLocationOnScreen(spot);
			return spot[1] > (root.getHeight() - root.getRootWindowInsets().getInsets(WindowInsets.Type.ime()).bottom) * 0.45f ? view : null;
		}
		if (!(view instanceof ViewGroup)) return null;
		ViewGroup group = (ViewGroup) view;
		for (int index = 0; index < group.getChildCount(); index++) {
			View found = input(group.getChildAt(index), root);
			if (found != null) return found;
		}
		return null;
	}

	private static void copy(String text) {
		ClipboardManager board = (ClipboardManager) app.getSystemService(Context.CLIPBOARD_SERVICE);
		board.setPrimaryClip(ClipData.newPlainText("Liquid Glass", text));
	}

	private static void toast(Context context, String text) {
		Toast.makeText(context, text, Toast.LENGTH_LONG).show();
	}

	private static Shader gleam(float width, float height, float radius, float turn) {
		if (Build.VERSION.SDK_INT < 33)
			return new LinearGradient(0, 0, width, height,
				new int[] {0x55FFFFFF, 0x00FFFFFF, 0x00FFFFFF, 0x38FFFFFF},
				new float[] {0f, 0.25f, 0.77f, 1f},
				Shader.TileMode.CLAMP);
		RuntimeShader shader = new RuntimeShader(RIM);
		shader.setFloatUniform("size", width, height);
		shader.setFloatUniform("radius", radius);
		light(shader, turn);
		return shader;
	}

	private static void light(Shader shader, float turn) {
		if (Build.VERSION.SDK_INT < 33) return;
		double at = Math.toRadians(45 + turn);
		((RuntimeShader) shader).setFloatUniform("light", (float) Math.cos(at), (float) Math.sin(at));
	}

	private static float dp(float value) {
		return value * app.getResources().getDisplayMetrics().density;
	}

	// Strip
	private static final class Strip {
		private final ColorDrawable paint = new ColorDrawable();
		private Drawable original;

		void cover(View view) {
			Drawable now = view.getBackground();
			if (now != paint && now != null && (original == null || !(now instanceof Chip))) original = now;
			paint.setColor(Color.alpha(color(original, 1, 1)) == 255 ? dim : Color.TRANSPARENT);
			if (now != paint) view.setBackground(paint);
		}

		void remove(View view) {
			if (view.getBackground() == paint) view.setBackground(original);
		}
	}

	// Film
	private static final class Film {
		private Bitmap shown;
		private Bitmap next;
		private boolean busy;

		Bitmap roll(SurfaceView from) {
			if (!from.getHolder().getSurface().isValid()) {
				shown = null;
				return null;
			}
			if (busy) return shown;
			int width = from.getWidth() / 3;
			int height = from.getHeight() / 3;
			if (next == null || next.getWidth() != width || next.getHeight() != height) next = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
			next.eraseColor(Color.TRANSPARENT);
			busy = true;
			PixelCopy.request(from, next, result -> {
				if (result != PixelCopy.SUCCESS) shown = null;
				boolean moved = result == PixelCopy.SUCCESS && (shown == null || !next.sameAs(shown));
				handler.postDelayed(() -> {
					if (moved) {
						Bitmap old = shown;
						shown = next;
						next = old;
					}
					busy = false;
					from.getRootView().invalidate();
				}, moved ? 30 : 300);
			}, handler);
			return shown;
		}
	}

	// Reach
	private static final class Reach {
		private Rect frame;
		private Rect space;
		private int top;
		private int bottom;
		private boolean lifted;
		private View anchor;
		private int gap;
		private int ground;
		private int keyboard;
		private long moved;

		private int screenTop(View view) {
			int[] spot = new int[2];
			view.getLocationOnScreen(spot);
			return spot[1];
		}

		private void shift(ViewGroup rows, int by) {
			for (int index = 0; index < rows.getChildCount(); index++) rows.getChildAt(index).offsetTopAndBottom(by);
		}

		private void pick(ViewGroup rows, int floor) {
			anchor = null;
			for (int index = 0; index < rows.getChildCount(); index++) {
				int at = screenTop(rows.getChildAt(index));
				if (at >= floor || anchor != null && at <= floor - gap) continue;
				anchor = rows.getChildAt(index);
				gap = floor - at;
			}
		}

		void stretch(View list, View root, boolean crowned) {
			ViewGroup rows = (ViewGroup) list;
			if (space == null && anchor == null) pick(rows, screenTop(list) + list.getHeight());
			if (space == null || list.getTop() != top || list.getBottom() != bottom || crowned && !lifted) {
				int at = rest(list, root);
				int rise = crowned ? Math.max(0, at) : 0;
				int drop = Math.max(0, root.getHeight() - at - list.getHeight());
				int above = rise + (space != null && list.getTop() == top ? list.getPaddingTop() - space.top : 0);
				int below = drop + (space != null && list.getBottom() == bottom ? list.getPaddingBottom() - space.bottom : 0);
				lifted |= crowned;
				if (above == 0 && below == 0) {
					if (space != null) list.setPadding(space.left, space.top, space.right, space.bottom);
				} else {
					if (space == null) space = new Rect(list.getPaddingLeft(), list.getPaddingTop(), list.getPaddingRight(), list.getPaddingBottom());
					frame = new Rect(list.getLeft(), frame != null && list.getTop() == top ? frame.top : list.getTop(),
						list.getRight(), frame != null && list.getBottom() == bottom ? frame.bottom : list.getBottom());
					top = list.getTop() - rise;
					bottom = list.getBottom() + drop;
					place(list, new Rect(frame.left, top, frame.right, bottom), space.top + above, space.bottom + below);
				}
			}
			int floor = screenTop(list) + list.getHeight() - (space == null ? 0 : list.getPaddingBottom() - space.bottom);
			int ime = root.getRootWindowInsets().getInsets(WindowInsets.Type.ime()).bottom;
			long now = SystemClock.uptimeMillis();
			boolean changed = floor != ground || ime != keyboard;
			if (changed) moved = now;
			ground = floor;
			keyboard = ime;
			boolean holding = anchor != null && anchor.getParent() == list && anchor.isAttachedToWindow() && now - moved < 800 && tapped < moved;
			int off = holding ? floor - gap - screenTop(anchor) : 0;
			if (holding && off == 0) return;
			if (off < 0 || holding && now - moved < 100) {
				shift(rows, off);
				if (Math.abs(floor - gap - screenTop(anchor)) > Math.abs(off)) shift(rows, -2 * off);
				list.forceLayout();
				list.measure(View.MeasureSpec.makeMeasureSpec(list.getWidth(), View.MeasureSpec.EXACTLY),
					View.MeasureSpec.makeMeasureSpec(list.getHeight(), View.MeasureSpec.EXACTLY));
				list.layout(list.getLeft(), list.getTop(), list.getRight(), list.getBottom());
				int left = anchor.getParent() == list ? floor - gap - screenTop(anchor) : 0;
				if (left < 0) shift(rows, left);
				return;
			}
			pick(rows, floor);
		}

		void remove(View list) {
			if (space == null) return;
			if (list.getTop() == top && list.getBottom() == bottom) place(list, frame, space.top, space.bottom);
			else list.setPadding(space.left, space.top, space.right, space.bottom);
		}

		private void place(View list, Rect to, int head, int foot) {
			list.setPadding(space.left, head, space.right, foot);
			list.measure(View.MeasureSpec.makeMeasureSpec(to.width(), View.MeasureSpec.EXACTLY),
				View.MeasureSpec.makeMeasureSpec(to.height(), View.MeasureSpec.EXACTLY));
			list.layout(to.left, to.top, to.right, to.bottom);
		}
	}

	// Chip
	private static final class Chip extends Drawable implements Drawable.Callback {
		final Drawable original;
		private final Paint sheen = new Paint(Paint.ANTI_ALIAS_FLAG);
		private final Paint rim = new Paint(Paint.ANTI_ALIAS_FLAG);
		private final Path shape = new Path();
		private final float top;
		private final float bottom;
		private final int strength;
		private final int fadeTop;
		private final int fadeBottom;

		Chip(Drawable original, float top, float bottom, int strength, int fadeTop, int fadeBottom) {
			this.original = original;
			this.fadeTop = fadeTop;
			this.fadeBottom = fadeBottom;
			this.top = top;
			this.bottom = bottom;
			this.strength = strength;
			sheen.setColor(0x0FFFFFFF);
			rim.setStyle(Paint.Style.STROKE);
			rim.setStrokeWidth(dp(1));
			rim.setBlendMode(BlendMode.PLUS);
			onBoundsChange(original.getBounds());
			setBounds(original.getBounds());
		}

		void wear(View view) {
			view.setBackground(this);
			original.setCallback(this);
			original.setVisible(true, false);
		}

		@Override
		public boolean isStateful() {
			return original.isStateful();
		}

		@Override
		protected boolean onStateChange(int[] state) {
			boolean changed = original.setState(state);
			if (changed) invalidateSelf();
			return changed;
		}

		@Override
		public void jumpToCurrentState() {
			original.jumpToCurrentState();
		}

		@Override
		public void setHotspot(float x, float y) {
			original.setHotspot(x, y);
		}

		@Override
		public void setHotspotBounds(int left, int top, int right, int bottom) {
			original.setHotspotBounds(left, top, right, bottom);
		}

		@Override
		public void invalidateDrawable(Drawable who) {
			invalidateSelf();
		}

		@Override
		public void scheduleDrawable(Drawable who, Runnable what, long when) {
			scheduleSelf(what, when);
		}

		@Override
		public void unscheduleDrawable(Drawable who, Runnable what) {
			unscheduleSelf(what);
		}

		@Override
		protected void onBoundsChange(Rect bounds) {
			Rect inner = new Rect(bounds);
			original.setBounds(inner);
			if (inner.isEmpty()) return;
			if (fadeTop != 0) sheen.setShader(new LinearGradient(0, inner.top, 0, inner.bottom, fadeTop, fadeBottom, Shader.TileMode.CLAMP));
			float up = Math.min(top, inner.height() / 2f);
			float down = Math.min(bottom, inner.height() / 2f);
			shape.rewind();
			shape.addRoundRect(new RectF(inner), new float[] {up, up, up, up, down, down, down, down}, Path.Direction.CW);
			if (up == 0 || down == 0) return;
			Shader edge = gleam(inner.width(), inner.height(), Math.max(up, down), 0);
			Matrix at = new Matrix();
			at.setTranslate(inner.left, inner.top);
			edge.setLocalMatrix(at);
			rim.setShader(edge);
		}

		@Override
		public void draw(Canvas canvas) {
			RectF box = new RectF(original.getBounds());
			int saved = strength < 255 ? canvas.saveLayerAlpha(box, strength) : canvas.save();
			original.draw(canvas);
			canvas.restoreToCount(saved);
			canvas.drawPath(shape, sheen);
			if (top > 0 && bottom > 0 && canvas.isHardwareAccelerated()) canvas.drawPath(shape, rim);
		}

		@Override
		public void getOutline(Outline outline) {
			original.getOutline(outline);
			if (!outline.isEmpty()) return;
			if (top > 0 && bottom > 0) outline.setRoundRect(getBounds(), top);
			else outline.setPath(shape);
		}

		@Override
		public void setAlpha(int alpha) {
			original.setAlpha(alpha);
		}

		@Override
		public void setColorFilter(ColorFilter filter) {
			original.setColorFilter(filter);
		}

		@Override
		public void setTintList(ColorStateList tint) {
			original.setTintList(tint);
		}

		@Override
		public void setTintMode(PorterDuff.Mode mode) {
			original.setTintMode(mode);
		}

		@Override
		public int getIntrinsicWidth() {
			return original.getIntrinsicWidth();
		}

		@Override
		public int getIntrinsicHeight() {
			return original.getIntrinsicHeight();
		}

		@Override
		public int getOpacity() {
			return PixelFormat.TRANSLUCENT;
		}
	}

	// Pane
	private static final class Pane {
		final View view;
		final View root;
		final boolean bar;
		final boolean typing;
		final boolean crown;
		final boolean header;
		private final Glass glass;
		private final Map<View, Drawable> hidden = new LinkedHashMap<>();
		private final Set<View> veiled = new LinkedHashSet<>();
		private final Set<View> flipped = new LinkedHashSet<>();
		private final Set<View> pressed = new LinkedHashSet<>();
		private final Set<View> clipped = new LinkedHashSet<>();
		private final Paint ink = new Paint();
		private final float raised;
		private ValueAnimator press;
		private ValueAnimator grow;
		private Drawable original;
		private View nudged;
		private boolean open;
		private int tint;
		int away;
		private boolean ready;
		private final boolean flips;

		Pane(View view, View root, boolean bar, float corner) {
			this(view, root, bar, corner, false);
		}

		Pane(View view, View root, boolean bar, float corner, boolean rimless) {
			this.view = view;
			this.root = root;
			this.bar = bar;
			typing = bar && input(view, root) != null;
			crown = corner == 0;
			header = crown && view.getWidth() >= root.getWidth() * 0.98f;
			flips = bar || header || !crown && view.getWidth() <= dp(56) && view.getHeight() <= dp(56);
			original = view.getBackground();
			Drawable plain = original instanceof Chip ? ((Chip) original).original : original;
			int fill = plain == null ? 0 : color(plain, view.getWidth() / 2, view.getHeight() / 2);
			for (View step = view; crown && Color.alpha(fill) != 255 && step != root; step = (View) step.getParent()) {
				Drawable behind = step.getBackground();
				if (behind != null && !behind.getBounds().isEmpty()) fill = color(behind, behind.getBounds().width() / 2, behind.getBounds().height() / 2);
			}
			glass = new Glass(typing ? dp(22) : corner, bar, Color.alpha(fill) == 255 ? fill : Color.rgb(32, 24, 38), rimless);
			if (rimless) {
				view.setOutlineProvider(new ViewOutlineProvider() {
					@Override
					public void getOutline(View card, Outline outline) {
						outline.setRoundRect(0, 0, card.getWidth(), card.getHeight(), corner);
					}
				});
				view.setClipToOutline(true);
				clipped.add(view);
			}
			raised = view.getElevation();
			if (view instanceof ScrollView) view.setElevation(Math.max(raised, dp(10)));
			ink.setColorFilter(new ColorMatrixColorFilter(new ColorMatrix(new float[] {
				0.333f, -0.667f, -0.667f, 0, 255,
				-0.667f, 0.333f, -0.667f, 0, 255,
				-0.667f, -0.667f, 0.333f, 0, 255,
				0, 0, 0, 1, 0})));
			if (!(view instanceof ScrollView) || view.getWidth() == root.getWidth()) return;
			View parent = (View) view.getParent();
			int[] spot = new int[2];
			parent.getLocationOnScreen(spot);
			boolean fresh = SystemClock.uptimeMillis() - tapped < 1500;
			float pivotX = fresh ? tapX - spot[0] - view.getLeft() + parent.getScrollX() : view.getWidth() / 2f;
			float pivotY = fresh ? tapY - spot[1] - view.getTop() + parent.getScrollY() : view.getHeight() / 2f;
			float fromX = Math.min(1, dp(48) / view.getWidth());
			float fromY = Math.min(1, dp(48) / view.getHeight());
			grow = ValueAnimator.ofFloat(0, 1);
			grow.setDuration(550);
			grow.setInterpolator(new LinearInterpolator());
			grow.addUpdateListener(step -> {
				float at = (float) step.getAnimatedValue();
				double time = at * 0.55;
				float spring = at == 1 ? 1 : 1 - (float) (Math.exp(-11 * time) * (Math.cos(11.2 * time) + 0.98 * Math.sin(11.2 * time)));
				Matrix scale = new Matrix();
				scale.setScale(fromX + (1 - fromX) * spring, fromY + (1 - fromY) * spring, pivotX, pivotY);
				view.setAnimationMatrix(at == 1 ? null : scale);
				view.setTransitionAlpha(Math.min(1, at * 4));
			});
			grow.start();
		}

		void update(boolean fresh) {
			cover();
			if (bar) lift();
			if (typing) flip();
			else if (flips) {
				if (glass.light <= 0.5f && glass.parts.stream().allMatch(part -> part.light <= 0.5f)) {
					for (View child : flipped) child.setLayerType(View.LAYER_TYPE_NONE, null);
					flipped.clear();
				} else {
					List<View> found = new ArrayList<>();
					if (header || bar) keys(view, found);
					else found.add(view);
					for (View key : found) {
						Rect box = area(key);
						Glass under = !header ? glass : glass.parts.stream()
							.filter(part -> box.centerX() >= part.atX && box.centerX() <= part.atX + part.width)
							.findFirst().orElse(null);
						if (under != null) ink(key, header && key.getWidth() > dp(56), under.light > 0.5f);
					}
				}
			}
			if (fresh || !ready) record();
		}

		void remove() {
			if (glass.turn != null) glass.turn.cancel();
			for (Glass part : glass.parts) if (part.turn != null) part.turn.cancel();
			if (view.getBackground() == glass) view.setBackground(original);
			view.setElevation(raised);
			restore();
			for (View strip : veiled) strip.setTransitionAlpha(1);
			if (nudged != null) nudged.setTranslationX(0);
			for (View child : flipped) child.setLayerType(View.LAYER_TYPE_NONE, null);
			for (View child : clipped) {
				child.setClipToOutline(false);
				child.setOutlineProvider(ViewOutlineProvider.BACKGROUND);
			}
			if (press != null) press.cancel();
			if (grow != null) {
				grow.cancel();
				view.setAnimationMatrix(null);
				view.setTransitionAlpha(1);
			}
			for (View key : pressed) {
				key.setScaleX(1);
				key.setScaleY(1);
				key.resetPivot();
			}
		}

		private void press(float x, float y) {
			if (!view.isShown()) return;
			int[] spot = new int[2];
			view.getLocationOnScreen(spot);
			float left = x - spot[0];
			float top = y - spot[1];
			if (left < 0 || top < 0 || left > view.getWidth() || top > view.getHeight()) return;
			Glass hit = !header ? glass : glass.parts.stream()
				.filter(part -> left >= part.atX && left <= part.atX + part.width && top >= part.atY && top <= part.atY + part.height)
				.findFirst().orElse(null);
			if (hit == null) return;
			if (press != null) press.cancel();
			for (View key : pressed) {
				key.setScaleX(1);
				key.setScaleY(1);
			}
			pressed.clear();
			for (Glass part : glass.parts) {
				part.swell = 0;
				part.touch(0, 0, 1, 0, 0);
			}
			if (!header) pressed.add(view);
			else {
				List<View> found = new ArrayList<>();
				keys(view, found);
				for (View key : found) {
					Rect box = area(key);
					if (box.centerX() < hit.atX || box.centerX() > hit.atX + hit.width) continue;
					key.setPivotX(hit.atX + hit.width / 2f - box.left);
					key.setPivotY(hit.atY + hit.height / 2f - box.top);
					pressed.add(key);
				}
			}
			if (bar) view.setPivotY(view.getHeight());
			press = ValueAnimator.ofFloat(0, 1);
			press.setDuration(600);
			press.setInterpolator(new LinearInterpolator());
			press.addUpdateListener(step -> {
				float at = (float) step.getAnimatedValue();
				float raise = at < 0.7f ? (float) Math.sin(Math.PI * at / 0.7f) : 0;
				float swell = at < 0.7f ? 0.06f * raise : -0.01f * (float) Math.sin(Math.PI * (at - 0.7f) / 0.3f);
				for (View key : pressed) {
					key.setScaleX(1 + swell);
					key.setScaleY(1 + swell);
				}
				if (header) hit.swell = swell;
				hit.touch(left, top, dp(60) + at * hit.width, 0.4f * (1 - at) * (1 - at), raise);
				view.invalidate();
			});
			press.start();
		}

		void judge(Bitmap screen) {
			if (!view.isShown() || header && !open) return;
			List<Glass> targets = header ? new ArrayList<>(glass.parts) : Collections.singletonList(glass);
			Rect region = new Rect();
			if (header) for (Glass part : targets) region.union((int) part.atX, (int) part.atY, (int) part.atX + part.width, (int) part.atY + part.height);
			else region.set((int) glass.atX, 0, view.getWidth(), view.getHeight());
			region.inset((int) Math.min(dp(header ? 4 : 20), region.width() / 8f), region.height() / 8);
			if (region.width() <= 0 || region.height() <= 0) return;
			List<Rect> icons = new ArrayList<>();
			List<View> queue = new ArrayList<>();
			queue.add(view);
			for (int next = 0; next < queue.size(); next++) {
				View from = queue.get(next);
				if (from.getVisibility() != View.VISIBLE) continue;
				if (from != view && from.getWidth() <= dp(28) && from.getHeight() <= dp(28)) icons.add(area(from));
				else if (from instanceof ViewGroup)
					for (int index = 0; index < ((ViewGroup) from).getChildCount(); index++) queue.add(((ViewGroup) from).getChildAt(index));
			}
			int[] spot = new int[2];
			view.getLocationInWindow(spot);
			float wide = (float) root.getWidth() / screen.getWidth();
			float tall = (float) root.getHeight() / screen.getHeight();
			Rect from = new Rect((int) ((spot[0] + region.left) / wide), (int) ((spot[1] + region.top) / tall),
				(int) ((spot[0] + region.right) / wide), (int) ((spot[1] + region.bottom) / tall));
			if (!from.intersect(0, 0, screen.getWidth(), screen.getHeight()) || from.isEmpty()) return;
			int[] pixels = new int[from.width() * from.height()];
			screen.getPixels(pixels, 0, from.width(), from.left, from.top, from.width(), from.height());
			for (Glass target : targets) {
				if (target.turn != null && target.turn.isRunning()) continue;
				float[] levels = new float[pixels.length];
				int count = 0;
				for (int index = 0; index < pixels.length; index++) {
					int x = (int) ((from.left + index % from.width() + 0.5f) * wide) - spot[0];
					int y = (int) ((from.top + index / from.width() + 0.5f) * tall) - spot[1];
					if (header && (x < target.atX || x >= target.atX + target.width)) continue;
					if (icons.stream().noneMatch(icon -> icon.contains(x, y))) levels[count++] = Color.luminance(pixels[index]);
				}
				if (count == 0) continue;
				Arrays.sort(levels, 0, count);
				float seen = (float) Math.pow(levels[count / 2], 1 / 2.2);
				float shade = Color.red(target.tone()) / 255f;
				float behind = (seen - 0.06f * (1 - target.light) - shade * target.amount()) / (1 - target.amount());
				boolean next = behind > (target.bright ? 0.4f : 0.55f);
				if (next == target.bright) continue;
				target.bright = next;
				target.turn = ValueAnimator.ofFloat(target.light, next ? 1 : 0);
				target.turn.setDuration(150);
				target.turn.addUpdateListener(step -> {
					target.shine((float) step.getAnimatedValue());
					view.invalidate();
				});
				target.turn.start();
			}
			if (!bar) return;
			int red = 0;
			int green = 0;
			int blue = 0;
			for (int pixel : pixels) {
				red += Color.red(pixel);
				green += Color.green(pixel);
				blue += Color.blue(pixel);
			}
			float[] hsv = new float[3];
			Color.RGBToHSV(red / pixels.length, green / pixels.length, blue / pixels.length, hsv);
			int strength = (int) Math.min(120, Math.max(0, hsv[1] - 0.15f) * hsv[2] * 400);
			hsv[1] = Math.min(1, hsv[1] * 1.6f);
			hsv[2] = 1;
			int spill = Color.HSVToColor(strength, hsv);
			if (spill != tint) {
				tint = spill;
				glass.spill.setShadowLayer(dp(20), 0, 0, spill);
				view.invalidate();
			}
		}

		private void ink(View from, boolean wide, boolean light) {
			Drawable back = from.getBackground();
			if (back != null && Color.alpha(color(back, from.getWidth() / 2, from.getHeight() / 2)) == 255) return;
			float small = dp(wide ? 16 : 28);
			if (from instanceof TextView || from.getWidth() <= small && from.getHeight() <= small) {
				if (light && from.getLayerType() == View.LAYER_TYPE_NONE) {
					from.setLayerType(View.LAYER_TYPE_HARDWARE, ink);
					flipped.add(from);
				}
				if (!light && flipped.remove(from)) from.setLayerType(View.LAYER_TYPE_NONE, null);
				return;
			}
			if (from instanceof ViewGroup)
				for (int index = 0; index < ((ViewGroup) from).getChildCount(); index++) ink(((ViewGroup) from).getChildAt(index), wide, light);
		}

		private void cover() {
			Drawable now = view.getBackground();
			if (now != glass) {
				boolean wraps = false;
				if (now instanceof LayerDrawable)
					for (int index = 0; index < ((LayerDrawable) now).getNumberOfLayers(); index++) wraps |= ((LayerDrawable) now).getDrawable(index) == glass;
				if (now != null && !wraps) original = now;
				view.setBackground(glass);
			}
			if (header) {
				int[] head = new int[2];
				view.getLocationOnScreen(head);
				open = reaches.keySet().stream().anyMatch(list -> {
					int[] at = new int[2];
					list.getLocationOnScreen(at);
					return list.isShown() && list.getRootView() == root && Math.abs(at[0] - head[0]) <= 2 && at[1] < head[1] + view.getHeight();
				});
				Drawable plate = open ? null : original;
				if (glass.plate != plate) {
					glass.plate = plate;
					view.invalidate();
				}
				if (!open) {
					for (Glass part : glass.parts) {
						if (part.light == 0 && !part.bright) continue;
						if (part.turn != null) part.turn.cancel();
						part.bright = false;
						part.shine(0);
					}
					restore();
					for (View line : veiled) line.setTransitionAlpha(1);
					veiled.clear();
					return;
				}
			}
			if (view instanceof ViewGroup) clear((ViewGroup) view);
		}

		private void restore() {
			for (Map.Entry<View, Drawable> entry : hidden.entrySet())
				if (entry.getKey().getBackground() == null) entry.getKey().setBackground(entry.getValue());
			hidden.clear();
		}

		private void clear(ViewGroup group) {
			for (int index = 0; index < group.getChildCount(); index++) {
				View child = group.getChildAt(index);
				boolean covers = bar
					? child.getWidth() >= view.getWidth() / 2
					: child.getWidth() >= view.getWidth() * 0.98f && child.getHeight() >= view.getHeight() / 2;
				if (covers && child.getBackground() != null) {
					if (!(child.getBackground() instanceof Glass)) hidden.put(child, child.getBackground());
					child.setBackground(null);
				}
				if (bar && !typing && covers && child instanceof ImageView && clipped.add(child)) {
					child.setOutlineProvider(new ViewOutlineProvider() {
						@Override
						public void getOutline(View image, Outline outline) {
							float radius = image.getHeight() / 2f;
							outline.setRoundRect((int) -radius, 0, image.getWidth(), image.getHeight(), radius);
						}
					});
					child.setClipToOutline(true);
				}
				if (child instanceof ViewGroup) clear((ViewGroup) child);
			}
		}

		private void lift() {
			int[] spot = new int[2];
			view.getLocationOnScreen(spot);
			int top = spot[1];
			int bottom = top + view.getHeight();
			Set<View> over = new LinkedHashSet<>();
			for (View child = view; child != root; child = (View) child.getParent()) {
				ViewGroup parent = (ViewGroup) child.getParent();
				if (parent.getClipChildren()) {
					parent.setClipChildren(false);
					opened.add(parent);
				}
				for (int index = 0; index < parent.indexOfChild(child); index++) {
					View strip = parent.getChildAt(index);
					if (strip.getWidth() < root.getWidth() * 0.9f || strip.getHeight() > view.getHeight() * 2) continue;
					strip.getLocationOnScreen(spot);
					if (spot[1] >= bottom || spot[1] + strip.getHeight() <= top) continue;
					over.add(strip);
				}
			}
			for (View strip : veiled) if (!over.contains(strip)) strip.setTransitionAlpha(1);
			for (View strip : over) strip.setTransitionAlpha(0);
			veiled.clear();
			veiled.addAll(over);
		}

		private void flip() {
			if (glass.light <= 0.5f) {
				for (View child : flipped) child.setLayerType(View.LAYER_TYPE_NONE, null);
				flipped.clear();
				return;
			}
			List<View> queue = new ArrayList<>();
			queue.add(view);
			for (int next = 0; next < queue.size(); next++) {
				ViewGroup group = (ViewGroup) queue.get(next);
				for (int index = 0; index < group.getChildCount(); index++) {
					View child = group.getChildAt(index);
					boolean holds = false;
					if (nudged != null) for (ViewParent step = nudged.getParent(); step != null && step != view; step = step.getParent()) holds |= step == child;
					if (holds) {
						if (flipped.remove(child)) child.setLayerType(View.LAYER_TYPE_NONE, null);
						queue.add(child);
						continue;
					}
					if (child.getLayerType() != View.LAYER_TYPE_NONE) continue;
					child.setLayerType(View.LAYER_TYPE_HARDWARE, ink);
					flipped.add(child);
				}
			}
		}

		private void record() {
			int width = view.getWidth();
			int height = view.getHeight();
			int[] spot = new int[2];
			view.getLocationInWindow(spot);
			if (width == 0 || height == 0 || spot[1] >= root.getHeight()) return;

			List<View> chain = chain();
			Matrix back = back(chain);
			if (back == null) return;

			RenderNode shared = backdrops.get(root);
			if (shared == null && (!header || open)) return;
			if (header && (press == null || !press.isRunning())) {
				ViewGroup bars = (ViewGroup) view;
				for (int index = 0; open && index < bars.getChildCount(); index++) {
					View line = bars.getChildAt(index);
					if (line.getHeight() > 0 && line.getHeight() <= dp(2) && line.getWidth() >= view.getWidth() * 0.98f) {
						line.setTransitionAlpha(0);
						veiled.add(line);
					}
				}
				List<View> found = new ArrayList<>();
				keys(view, found);
				found.sort((first, second) -> area(first).left - area(second).left);
				int size = (int) dp(40);
				int middle = found.isEmpty() ? 0 : area(found.get(0)).centerY();
				List<Rect> boxes = new ArrayList<>();
				boolean grouping = false;
				for (View key : found) {
					Rect box = area(key);
					if (box.width() > dp(56)) {
						Rect drawn = new Rect();
						content(key, drawn);
						if (!drawn.isEmpty()) box = drawn;
						int left = Math.max(box.left - (int) dp(8), boxes.isEmpty() ? 0 : boxes.get(boxes.size() - 1).right + (int) dp(4));
						int half = Math.max(size / 2, drawn.height() / 2 + (int) dp(2));
						boxes.add(new Rect(left, middle - half, box.right + (int) dp(12), middle + half));
						grouping = false;
						continue;
					}
					circle(key);
					Rect round = new Rect(box.centerX() - size / 2, middle - size / 2, box.centerX() + size / 2, middle + size / 2);
					Rect before = boxes.isEmpty() ? null : boxes.get(boxes.size() - 1);
					if (grouping && round.left - before.right < dp(8)) before.right = round.right;
					else boxes.add(round);
					grouping = true;
				}
				for (int index = 0; index < boxes.size() - 1; index++) boxes.get(index).right = Math.min(boxes.get(index).right, boxes.get(index + 1).left - (int) dp(4));
				for (int index = 0; index < boxes.size(); index++) {
					if (index == glass.parts.size()) {
						Glass made = new Glass(dp(100), false, glass.base, false);
						made.floating = true;
						made.shine(glass.light);
						glass.parts.add(made);
					}
					Glass part = glass.parts.get(index);
					part.atX = boxes.get(index).left;
					part.atY = boxes.get(index).top;
					part.resize(boxes.get(index).width(), boxes.get(index).height());
				}
				while (glass.parts.size() > boxes.size()) glass.parts.remove(glass.parts.size() - 1);
			} else if (typing) {
				List<View> found = new ArrayList<>();
				keys(view, found);
				found.sort((first, second) -> area(first).left - area(second).left);
				View plus = found.size() < 2 ? null : found.get(0);
				if (plus != null && (plus.getWidth() > dp(40) || area(plus).left > width * 0.2f)) plus = null;
				if (nudged != null && nudged != plus) nudged.setTranslationX(0);
				nudged = plus;
				int inset = plus == null ? 0 : (int) dp(7);
				int left = plus == null ? 0 : area(found.get(1)).left;
				int low = height - inset;
				List<View> queue = new ArrayList<>();
				queue.add(view);
				for (int next = 0; next < queue.size(); next++) {
					View child = queue.get(next);
					if (child == plus || child.getVisibility() != View.VISIBLE || child.getAlpha() == 0) continue;
					if (child != view && (child instanceof ImageView || child.getBackground() != null) && child.getWidth() <= dp(48) && child.getHeight() >= dp(24) && child.getHeight() <= dp(48))
						low = Math.max(low, area(child).bottom + (int) dp(2));
					else if (child instanceof ViewGroup)
						for (int index = 0; index < ((ViewGroup) child).getChildCount(); index++) queue.add(((ViewGroup) child).getChildAt(index));
				}
				if (glass.atX != left || glass.atY != inset || glass.height != low - inset) {
					view.invalidate();
				}
				glass.atX = left;
				glass.atY = inset;
				glass.resize(width - left, low - inset);
				if (plus == null) glass.parts.clear();
				else {
					int size = (int) dp(44);
					Rect round = new Rect(left - (int) dp(6) - size, low - size, left - (int) dp(6), low);
					if (glass.parts.isEmpty()) {
						Glass made = new Glass(dp(100), true, glass.base, false);
						made.shine(glass.light);
						glass.parts.add(made);
					}
					Glass part = glass.parts.get(0);
					part.atX = round.left;
					part.atY = round.top;
					part.resize(size, size);
					plus.setTranslationX(round.centerX() - area(plus).centerX());
					for (View step = plus; step != view; step = (View) step.getParent()) {
						ViewGroup parent = (ViewGroup) step.getParent();
						if (!parent.getClipChildren()) continue;
						parent.setClipChildren(false);
						opened.add(parent);
					}
				}
			} else if (!header) glass.resize(width, height);
			if (bar) glass.place(spot[0] + (int) glass.atX, root.getWidth());
			if (!header) copy(glass, back, shared);
			for (Glass part : glass.parts) copy(part, back, shared);
			if (!ready) {
				ready = true;
				view.invalidate();
			}
		}

		private void copy(Glass into, Matrix back, RenderNode shared) {
			Canvas canvas = into.node.beginRecording();
			if (bar || header) canvas.drawColor(into.base);
			if (!header || open) {
				canvas.translate(-into.atX, -into.atY);
				canvas.concat(back);
				canvas.drawRenderNode(shared);
			}
			into.node.endRecording();
		}

		private void keys(View from, List<View> found) {
			if (from.getVisibility() != View.VISIBLE || from.getAlpha() == 0 || from.getWidth() == 0 || from.getHeight() == 0) return;
			if (from != view && (from.isFocusable() || from.isClickable())) {
				found.add(from);
				return;
			}
			if (from instanceof ViewGroup)
				for (int index = 0; index < ((ViewGroup) from).getChildCount(); index++) keys(((ViewGroup) from).getChildAt(index), found);
		}

		private Rect area(View of) {
			int[] origin = new int[2];
			view.getLocationOnScreen(origin);
			int[] at = new int[2];
			of.getLocationOnScreen(at);
			int left = Math.round((at[0] - origin[0]) / view.getScaleX()) - (int) of.getTranslationX();
			int top = Math.round((at[1] - origin[1]) / view.getScaleY());
			return new Rect(left, top, left + of.getWidth(), top + of.getHeight());
		}

		private void content(View from, Rect into) {
			if (from.getVisibility() != View.VISIBLE || from.getWidth() == 0 || from.getHeight() == 0) return;
			if (!(from instanceof ViewGroup) || ((ViewGroup) from).getChildCount() == 0) {
				into.union(area(from));
				return;
			}
			for (int index = 0; index < ((ViewGroup) from).getChildCount(); index++) content(((ViewGroup) from).getChildAt(index), into);
		}

		private void circle(View from) {
			boolean icons = true;
			if (from instanceof ViewGroup)
				for (int index = 0; index < ((ViewGroup) from).getChildCount(); index++) {
					View child = ((ViewGroup) from).getChildAt(index);
					icons &= child instanceof ImageView;
					circle(child);
				}
			if (from.getBackground() == null || from.getWidth() != from.getHeight()) return;
			if (clipped.add(from)) from.setOutlineProvider(new ViewOutlineProvider() {
				@Override
				public void getOutline(View button, Outline outline) {
					outline.setOval(0, 0, button.getWidth(), button.getHeight());
				}
			});
			from.setClipToOutline(icons);
		}

		private List<View> chain() {
			List<View> chain = new ArrayList<>();
			for (View step = view; step != root; step = (View) step.getParent()) chain.add(0, step);
			chain.add(0, root);
			return chain;
		}

		private Matrix back(List<View> chain) {
			Matrix place = new Matrix();
			for (int index = 1; index < chain.size(); index++) {
				View parent = chain.get(index - 1);
				View child = chain.get(index);
				place.preTranslate(child.getLeft() - parent.getScrollX(), child.getTop() - parent.getScrollY());
				if (child.getAnimationMatrix() != null) place.preConcat(child.getAnimationMatrix());
				place.preConcat(child.getMatrix());
			}
			Matrix back = new Matrix();
			return place.invert(back) ? back : null;
		}

		static void move(Canvas canvas, View parent, View child) {
			canvas.translate(child.getLeft() - parent.getScrollX(), child.getTop() - parent.getScrollY());
			canvas.concat(child.getMatrix());
		}
	}

	// Glass
	private static final class Glass extends Drawable {
		final RenderNode node = new RenderNode("glass");
		final List<Glass> parts = new ArrayList<>();
		float light;
		float atX;
		float atY;
		boolean floating;
		boolean bright;
		ValueAnimator turn;
		float swell;
		Drawable plate;
		private final Path shape = new Path();
		private final Paint rim = new Paint(Paint.ANTI_ALIAS_FLAG);
		private final Paint cast = new Paint(Paint.ANTI_ALIAS_FLAG);
		private final Paint veil = new Paint();
		private final Paint sheen = new Paint();
		private final Paint glow = new Paint();
		private final Paint spill = new Paint(Paint.ANTI_ALIAS_FLAG);
		private RuntimeShader lens;
		private float lift;
		private final RectF under = new RectF();
		private final Rect reach = new Rect();
		private final float corner;
		private final boolean bar;
		private final boolean rimless;
		final int base;
		private int width;
		private int height;

		Glass(float corner, boolean bar, int base, boolean rimless) {
			this.rimless = rimless;
			this.corner = corner;
			this.bar = bar;
			this.base = base;
			cast.setColor(Color.BLACK);
		}

		int tone() {
			return (int) new ArgbEvaluator().evaluate(light, bar ? Color.rgb(20, 17, 26) : base, Color.rgb(244, 243, 247));
		}

		float amount() {
			return large() ? 0.62f : 0.28f + 0.2f * light;
		}

		private boolean large() {
			return !bar && height > dp(120);
		}

		void resize(int nextWidth, int nextHeight) {
			if (width == nextWidth && height == nextHeight) return;
			width = nextWidth;
			height = nextHeight;
			float radius = Math.min(height / 2f, corner);
			node.setPosition(0, 0, width, height);
			shape.reset();
			shape.addRoundRect(0, 0, width, height, radius, radius, Path.Direction.CW);
			sheen.setShader(new LinearGradient(0, 0, 0, height, 0x30FFFFFF, 0x0CFFFFFF, Shader.TileMode.CLAMP));
			rim.setStyle(Paint.Style.STROKE);
			rim.setStrokeWidth(dp(1));
			rim.setBlendMode(BlendMode.PLUS);
			rim.setShader(gleam(width, height, radius, angle));
			bend();
		}

		void lean() {
			for (Glass part : parts) part.lean();
			if (rim.getShader() == null) return;
			light(rim.getShader(), angle);
			invalidateSelf();
		}

		void place(int x, int screenWidth) {
			RectF next = new RectF(-x, -dp(28), screenWidth - x, height);
			if (next.equals(under)) return;
			under.set(next);
			next.roundOut(reach);
			reach.union(-(int) dp(24), -(int) dp(24), width + (int) dp(24), height + (int) dp(24));
			reach.offset((int) atX, (int) atY);
			shade();
			invalidateSelf();
		}

		void touch(float x, float y, float radius, float strength, float raise) {
			for (Glass part : parts) part.touch(x, y, radius, strength, raise);
			glow.setShader(new RadialGradient(x - atX, y - atY, radius, (int) (strength * 255) << 24 | 0xFFFFFF, 0x00FFFFFF, Shader.TileMode.CLAMP));
			lift = raise;
			if (width > 0) bend();
			invalidateSelf();
		}

		void shine(float value) {
			for (Glass part : parts) part.shine(value);
			light = value;
			if (width > 0) bend();
			shade();
			invalidateSelf();
		}

		private void shade() {
			int color = (int) new ArgbEvaluator().evaluate(light, Color.rgb(10, 8, 14), Color.rgb(246, 245, 249));
			veil.setShader(new LinearGradient(0, under.top, 0, under.bottom,
				new int[] {color & 0xFFFFFF, color & 0xFFFFFF | (int) (115 - 90 * light) << 24, color & 0xFFFFFF},
				new float[] {0f, 0.55f, 1f},
				Shader.TileMode.CLAMP));
			cast.setShadowLayer(dp(24), 0, dp(4), Color.argb((int) (72 - 36 * light), 0, 0, 0));
		}

		private void bend() {
			float soft = dp(corner == 0 ? 10 : large() ? 24 : 4 + 4 * lift);
			RenderEffect blur = RenderEffect.createBlurEffect(soft, soft, Shader.TileMode.MIRROR);
			if (Build.VERSION.SDK_INT < 33 || corner == 0) {
				node.setRenderEffect(blur);
				return;
			}
			int tone = tone();
			if (lens == null) lens = new RuntimeShader(SHADER);
			lens.setFloatUniform("size", width, height);
			lens.setFloatUniform("radius", Math.min(height / 2f, corner));
			lens.setFloatUniform("bezel", Math.min(dp(20), Math.min(width, height) * 0.35f));
			lens.setFloatUniform("bend", Math.min(dp(32), Math.min(width, height) * 0.6f));
			lens.setFloatUniform("tone", Color.red(tone) / 255f, Color.green(tone) / 255f, Color.blue(tone) / 255f);
			lens.setFloatUniform("amount", amount());
			lens.setFloatUniform("rich", 1.5f);
			lens.setFloatUniform("body", large() ? 0.07f : 0);
			lens.setFloatUniform("lift", 0.06f * (1 - light));
			node.setRenderEffect(RenderEffect.createChainEffect(RenderEffect.createRuntimeShaderEffect(lens, "content"), blur));
		}

		@Override
		public void draw(Canvas canvas) {
			if (plate != null) {
				plate.setBounds(getBounds());
				plate.draw(canvas);
			}
			if (!canvas.isHardwareAccelerated()) return;
			if (node.hasDisplayList()) {
				int placed = canvas.save();
				canvas.translate(atX, atY);
				canvas.scale(1 + swell, 1 + swell, width / 2f, height / 2f);
				paint(canvas);
				canvas.restoreToCount(placed);
			}
			for (Glass part : parts) part.draw(canvas);
		}

		private void paint(Canvas canvas) {
			if (bar || floating) {
				canvas.drawRect(under, veil);
				int held = canvas.save();
				canvas.clipOutPath(shape);
				canvas.drawPath(shape, cast);
				canvas.drawPath(shape, spill);
				canvas.restoreToCount(held);
			}
			int saved = canvas.save();
			canvas.clipPath(shape);
			canvas.drawRenderNode(node);
			if (corner == 0) {
				canvas.drawColor(0x80000000 | base & 0xFFFFFF);
				canvas.restoreToCount(saved);
				return;
			}
			if (Build.VERSION.SDK_INT < 33) canvas.drawColor((int) (amount() * 255) << 24 | tone() & 0xFFFFFF);
			if (glow.getShader() != null) canvas.drawRect(0, 0, width, height, glow);
			if (lift > 0) canvas.drawColor((int) (lift * 24) << 24 | 0xFFFFFF);
			if (rimless) canvas.drawRect(0, 0, width, height, sheen);
			canvas.restoreToCount(saved);
			if (!rimless) canvas.drawPath(shape, rim);
		}

		@Override
		public Rect getDirtyBounds() {
			return reach.isEmpty() ? getBounds() : reach;
		}

		@Override
		public void getOutline(Outline outline) {
			if (bar) return;
			outline.setRoundRect(getBounds(), corner);
			outline.setAlpha(1);
		}

		@Override
		public void setAlpha(int alpha) {
		}

		@Override
		public void setColorFilter(ColorFilter filter) {
		}

		@Override
		public int getOpacity() {
			return PixelFormat.TRANSLUCENT;
		}
	}
}
