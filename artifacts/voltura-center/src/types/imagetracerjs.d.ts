declare module "imagetracerjs" {
  type ImageDataInput = {
    width: number;
    height: number;
    data: Uint8ClampedArray;
  };

  type Options = Record<string, string | number | boolean>;

  const ImageTracer: {
    imagedataToSVG(imageData: ImageDataInput, options?: Options): string;
  };

  export default ImageTracer;
}
