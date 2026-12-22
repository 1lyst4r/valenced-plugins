package app.valenced.plugins;

import kotlin.Unit;
import kotlin.jvm.functions.Function1;

public final class PluginBuilder {
	public native void start(Function1<? super PluginScope, Unit> block);

	public native void stop(Function1<? super PluginScope, Unit> block);
}
