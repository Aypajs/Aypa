// The site brings its own fonts, instead of the one from VitePress.
import DefaultTheme from "vitepress/theme-without-fonts";
import "@fontsource-variable/onest/wght.css";
import "@fontsource-variable/jetbrains-mono/wght.css";
import "./style.css";
import "./home.css";

export default DefaultTheme;
