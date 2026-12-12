"""Small offline tests, including the GLB bytes a viewer receives."""
import contextlib
import io
import json
import struct
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import shape_lab as lab
import numpy as np
from PIL import Image

SAMPLES = Path(__file__).resolve().parent/'examples'


class ShapeLabTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(dir=SAMPLES.parent)
        self.addCleanup(tmp.cleanup)
        self.out = Path(tmp.name)

    def invoke(self, side):
        args = ['shape_lab.py', str(SAMPLES/'moon.png'), str(SAMPLES/side), '-o', str(self.out)]
        with patch.object(sys, 'argv', args), contextlib.redirect_stdout(io.StringIO()):
            return lab.main()

    def test_export_and_read_mesh(self):
        self.assertEqual(self.invoke('sun.png'), 0)
        buf = (self.out/'shape.glb').read_bytes()
        self.assertEqual(struct.unpack_from('<4sII',buf), (b'glTF',2,len(buf)))
        length = struct.unpack_from('<I',buf,12)[0]
        info = json.loads(buf[20:20+length])
        mesh = []
        for view, accessor in zip(info['bufferViews'], info['accessors']):
            dtype = '<f4' if accessor['componentType'] == 5126 else '<u4'
            raw = np.frombuffer(buf, dtype, view['byteLength']//4, 28+length+view['byteOffset'])
            mesh.append(raw.reshape(-1,3))
        stats = lab.topology(mesh)
        self.assertEqual((stats['components'], stats['handles'], stats['closed_edges']), (1,1,True))
        np.testing.assert_allclose(np.linalg.norm(mesh[1], axis=1), 1, atol=1e-5)
        for name,label in [('moon.png','front'), ('sun.png','side')]:
            target = lab.read_mask(SAMPLES/name)
            np.testing.assert_array_equal(lab.projection(mesh,target.shape,120,label),target)

    def test_gap_writes_diagnostics_without_model(self):
        self.assertEqual(self.invoke('gap.png'), 1)
        report = json.loads((self.out/'report.json').read_text())
        self.assertFalse((self.out/'shape.glb').exists())
        self.assertTrue((self.out/'proof.png').is_file())
        self.assertEqual(report['front']['unmatched_rows'], list(range(58,64)))
        self.assertEqual(report['mesh']['components'], 2)
        self.assertEqual(report['front']['missing_pixels'], 180)

    def test_matching_rows_alone_do_not_imply_one_object(self):
        front = np.array([[1,0,0,1]]*5, dtype=bool)
        _, report, _ = lab.analyze(front,np.ones((5,2),bool))
        self.assertEqual(report['front']['iou'], 1)
        self.assertEqual(report['mesh']['components'], 2)
        self.assertFalse(report['exported'])

    def test_no_overlap(self):
        front = np.array([[1],[0]],dtype=bool)
        mesh, report, _ = lab.analyze(front,~front)
        self.assertIsNone(mesh)
        self.assertFalse(report['exported'])

    def test_input_boundaries(self):
        image = Image.new('RGBA',(3,2),(0,0,0,0))
        path = self.out/'single.png'
        image.putpixel((1,1),(0,0,0,255))
        image.save(path)
        ink = lab.read_mask(path)
        self.assertEqual(ink.sum(),1)
        self.assertTrue(lab.analyze(ink,ink[:,1:2])[1]['exported'])
        with self.assertRaises(ValueError):
            lab.analyze(ink,ink[:1])
        with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
            self.invoke('sun.png')
        Image.new('L',(129,1)).save(path)
        with self.assertRaises(ValueError):
            lab.read_mask(path)
        comb = np.indices((128,128))[1]%2==0
        with self.assertRaises(ValueError):
            lab.analyze(comb,comb)


if __name__ == '__main__':
    unittest.main()
