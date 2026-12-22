package app.valenced.plugins;

import kotlin.Unit;
import kotlin.jvm.functions.Function1;

public final class PluginBuilderKt {
	public static native PluginBuilder plugin(Function1<? super PluginBuilder, Unit> block);
}
