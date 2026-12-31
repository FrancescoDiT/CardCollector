import { Archivo, Bricolage_Grotesque, Geist } from "next/font/google";

// The build downloads them once, and the app gives them from its own address.
const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"], axes: ["wdth"] });
const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const bricolage = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"], axes: ["wdth"] });

/** For `html`. The settings choose one of the three. */
export const FONTS = `${archivo.variable} ${geist.variable} ${bricolage.variable} antialiased`;
